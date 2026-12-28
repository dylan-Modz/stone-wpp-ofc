import test from 'node:test';
import assert from 'node:assert/strict';
import { modifySdpForRelay, readIceUfrag } from './sdp.js';
import { WaRelayRegistration } from './WaRelayRegistration.js';
import { ConnectionState, createLeg } from './leg.js';
import { parseStunResponse } from './stun.js';
import { nodeCrypto } from '../node/crypto.js';
import { createNoopLogger } from '../logger.js';

const sdp = 'v=0\r\na=setup:actpass\r\na=ice-ufrag:local123\r\na=ice-pwd:localpassword12345678901234\r\na=fingerprint:sha-256 00\r\na=max-message-size:65536\r\n';
const relay = (authToken, token) => ({
    authToken, token, key: 'relaypassword12345678901234',
    ip: '192.0.2.1', port: 3480, authTokenId: '1'
});

test('keeps the valid auth token and password without changing credentials', () => {
    const info = relay('authOriginal123', 'tokenOriginal456');
    const result = modifySdpForRelay(sdp, info);
    assert.equal(readIceUfrag(result), 'authOriginal123');
    assert.match(result, /a=ice-pwd:relaypassword12345678901234\r\n/);
    assert.match(result, /192\.0\.2\.1 3480 typ host/);
    assert.equal(info.authToken, 'authOriginal123');
});

for (const [caseName, authToken] of [
    ['oversized', 'a'.repeat(257)],
    ['undersized', 'abc'],
    ['missing', undefined],
    ['line break', 'abc\r\ndef']
]) {
    test('uses the exact relay token when the auth token is ' + caseName, () => {
        const info = relay(authToken, 'validRelay123');
        assert.equal(readIceUfrag(modifySdpForRelay(sdp, info)), 'validRelay123');
        assert.equal(info.authToken, authToken);
        assert.equal(info.token, 'validRelay123');
    });
}
test('accepts both ICE ufrag length boundaries', () => {
    assert.equal(readIceUfrag(modifySdpForRelay(sdp, relay('A'.repeat(4), 'otherToken'))), 'AAAA');
    assert.equal(readIceUfrag(modifySdpForRelay(sdp, relay('A'.repeat(256), 'otherToken'))), 'A'.repeat(256));
});
test('rejects both invalid credentials without truncating or leaking either one', () => {
    const oversized = 'sensitive' + 'a'.repeat(260);
    assert.throws(() => modifySdpForRelay(sdp, relay(oversized, 'abc')), error => {
        assert.equal(error.code, 'STONE_VOIP_INVALID_ICE_UFRAG');
        assert.ok(!error.message.includes(oversized));
        assert.ok(!error.message.includes('abc'));
        return true;
    });
});

function registeredUsernames(info) {
    const sent = [];
    const reg = new WaRelayRegistration({ crypto: nodeCrypto, logger: createNoopLogger(), now: Date.now, send: (_leg, packet) => sent.push(new Uint8Array(packet)) });
    reg.setSsrc(128);
    const conn = createLeg(info, 0, 'test-leg');
    conn.state = ConnectionState.Open;
    conn.channel = { readyState: 'open' };
    conn.localUfrag = 'local123';
    reg.sendStunAllocateOnOpen(conn);
    conn.state = ConnectionState.Closed;
    return sent.flatMap(packet => parseStunResponse(packet)?.attributes || []).filter(attr => attr.typeName === 'USERNAME').map(attr => new TextDecoder().decode(attr.data));
}
test('STUN registration starts with the same fallback credential selected for SDP', () => {
    assert.deepEqual(registeredUsernames(relay('a'.repeat(257), 'validRelay123')), ['validRelay123:local123']);
});
test('STUN keeps its existing auth-token and alternate-token ladder when both are valid', () => {
    assert.deepEqual(registeredUsernames(relay('authOriginal123', 'tokenOriginal456')), ['authOriginal123:local123', 'tokenOriginal456:local123']);
});
test('STUN does not send a binding using an invalid pair after credentials rotate', () => {
    assert.deepEqual(registeredUsernames(relay('abc', 'xyz')), []);
});
