import test from 'node:test';
import assert from 'node:assert/strict';
import { planRelayInfos } from './relay-info.js';
import { WaRelayLegDialer } from './WaRelayLegDialer.js';
import { WaRelayRegistration } from './WaRelayRegistration.js';
import { ConnectionState, createLeg, releaseLeg } from './leg.js';
import { parseStunResponse } from './stun.js';
import { nodeCrypto } from '../node/crypto.js';
import { createNoopLogger } from '../logger.js';

const rawToken = Uint8Array.from({ length: 240 }, (_, i) => i);
const token = Buffer.from(rawToken).toString('base64');
const relay = (overrides = {}) => ({
    ip: '192.0.2.1', port: 3480, originalPort: 3478,
    name: 'test-relay', authTokenId: '1', authToken: undefined,
    key: 'relaypassword12345678901234', token, rawToken,
    ...overrides
});
const plan = (relays, mode = 'required', canDialRaw = true) => planRelayInfos(relays, mode, canDialRaw);

test('uses the advertised UDP port for the exact 320-character token failure in the logs', () => {
    assert.equal(token.length, 320);
    const { infos, iceFallbacks } = plan([relay()]);
    assert.equal(infos[0].transport, 'raw-udp');
    assert.equal(infos[0].port, 3478);
    assert.equal(infos[0].fallbackPort, 3480);
    assert.strictEqual(infos[0].rawToken, rawToken);
    assert.equal(infos[0].token, token);
    assert.equal(iceFallbacks.length, 1);
});

test('mixes normal WebRTC and raw UDP without changing a valid relay', () => {
    const { infos, iceFallbacks } = plan([relay({ authToken: 'validOriginal' }), relay({ ip: '2001:db8::1' })]);
    assert.equal(infos[0].transport, undefined);
    assert.equal(infos[0].port, 3480);
    assert.equal(infos[1].transport, 'raw-udp');
    assert.equal(infos[1].port, 3478);
    assert.equal(iceFallbacks.length, 1);
});

test('keeps WebRTC if the alternate original token is valid', () => {
    assert.equal(plan([relay({ authToken: 'a'.repeat(257), token: 'validOriginal' })]).infos[0].transport, undefined);
});

test('does not force raw UDP without a binary token, a key, or an available raw UDP host', () => {
    for (const overrides of [{ rawToken: undefined }, { rawToken: new Uint8Array(0) }, { key: '' }]) {
        assert.equal(plan([relay(overrides)]).infos[0].transport, undefined);
    }
    assert.equal(plan([relay()], 'required', false).infos[0].transport, undefined);
});

test('preserves explicit raw UDP and all-raw mode, including unsupported-host skip', () => {
    assert.equal(plan([relay({ transport: 'raw-udp', authToken: 'validOriginal' })]).infos[0].transport, 'raw-udp');
    assert.equal(plan([relay({ authToken: 'validOriginal' })], 'all').infos[0].transport, 'raw-udp');
    assert.deepEqual(plan([relay({ transport: 'raw-udp' })], 'required', false).undialable, ['test-relay']);
    assert.equal(plan([relay()], 'all').iceFallbacks.length, 0);
});

test('dials the raw adapter and registers the complete original credential with authenticated STUN', async () => {
    const { infos } = plan([relay()]);
    const conn = createLeg(infos[0], 0, 'test-leg');
    const logger = createNoopLogger();
    const packets = [];
    const reg = new WaRelayRegistration({ crypto: nodeCrypto, logger, now: Date.now, send: (_leg, packet) => { packets.push(new Uint8Array(packet)); return true; } });
    reg.setSsrc(128);
    let udpPort;
    let rtcCalls = 0;
    const dialer = new WaRelayLegDialer({
        logger, legs: new Map(),
        createPeerConnection: async () => { rtcCalls++; throw new Error('unexpected WebRTC'); },
        createRawUdpLeg: opts => {
            udpPort = opts.port;
            return { isOpen: true, open: () => opts.onOpen(), close() {} };
        },
        onOpen: (leg, raw) => {
            assert.equal(raw, true);
            leg.state = ConnectionState.Open;
            assert.equal(reg.sendRawAllocate(leg, 'test'), true);
        },
        onFailure: (_leg, reason) => assert.fail(reason),
        onClosed() {}, onMessage() {}
    });
    try {
        await dialer.dial(conn);
        assert.equal(rtcCalls, 0);
        assert.equal(udpPort, 3478);
        assert.equal(packets.length, 1);
        const packet = parseStunResponse(packets[0]);
        assert.equal(packet.method, 'allocate');
        assert.deepEqual(packet.attributes.find(a => a.type === 0x4000).data, rawToken);
        assert.equal(packet.attributes.find(a => a.type === 0x0008).length, 20);
        assert.ok(!packet.attributes.some(a => a.type === 0x0006));
    } finally {
        conn.state = ConnectionState.Closed;
        releaseLeg(conn, true, logger);
    }
});
