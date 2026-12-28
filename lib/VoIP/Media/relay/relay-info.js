import { bytesToHex, TEXT_ENCODER } from '../bytes.js';
import { selectRelayIceUfrag } from './sdp.js';
/**
 * The port a web client's relay media rides on, unless the advertised one is dialled. A mobile
 * primary's legs open here, a companion's on the advertised one; see `RelayInfo.fallbackPort`.
 */
export const TRUE_WEB_CLIENT_RELAY_PORT = 3480;
export function makeConnectionId(ip, port, authTokenId) {
    const base = ip.includes(':') ? `[${ip}]:${port}` : `${ip}:${port}`;
    return authTokenId ? `${base}#${authTokenId}` : base;
}
/** The address part of a relay key, without its auth token id. */
export function relayAddressOf(relayKey) {
    const hash = relayKey.indexOf('#');
    return hash < 0 ? relayKey : relayKey.slice(0, hash);
}
/**
 * Whether a leg to the same address can take `next`'s credentials without a new socket. A raw
 * leg always can; a WebRTC leg keeps its connection through a rotated auth token, but not
 * through a new relay key or auth token id.
 */
export function canReregisterInPlace(held, next) {
    if (held.transport !== next.transport)
        return false;
    if (held.transport === 'raw-udp')
        return true;
    return held.key === next.key && held.authTokenId === next.authTokenId;
}
/** Keys the one-way credential fingerprints logs carry instead of the credentials. */
const CREDENTIAL_FINGERPRINT_KEY = TEXT_ENCODER.encode('relay-credential-fingerprint');
/** A short one-way fingerprint that tells two credentials apart without showing either. */
export function credentialFingerprint(crypto, credential) {
    const digest = crypto.hmacSha1(CREDENTIAL_FINGERPRINT_KEY, TEXT_ENCODER.encode(credential));
    return bytesToHex(digest.subarray(0, 4));
}
/**
 * Turns a batch into the relays to dial. Keep WebRTC when an original ICE credential fits;
 * when neither original credential fits, use the existing authenticated raw UDP path if
 * the host can dial it and the original binary token and key are present. Explicit raw UDP
 * choices retain their existing behavior.
 */
export function planRelayInfos(relays, rawUdpLegs, canDialRaw) {
    const infos = [];
    const undialable = [];
    const iceFallbacks = [];
    for (const relay of relays) {
        const requestedRaw = relay.transport === 'raw-udp' || rawUdpLegs === 'all';
        const iceFallback = !requestedRaw && canDialRaw &&
            !selectRelayIceUfrag(relay) &&
            relay.rawToken instanceof Uint8Array && relay.rawToken.length > 0 &&
            typeof relay.key === 'string' && relay.key.length > 0;
        const rawUdp = requestedRaw || iceFallback;
        if (relay.transport === 'raw-udp' && !canDialRaw) {
            undialable.push(relay.name || relay.ip);
            continue;
        }
        const transport = rawUdp && canDialRaw ? 'raw-udp' : undefined;
        const webClientPort = relay.port || TRUE_WEB_CLIENT_RELAY_PORT;
        // Only WebRTC legs move to the web client port; a raw leg keeps the advertised one.
        const port = transport ? (relay.originalPort ?? webClientPort) : webClientPort;
        const connectionId = makeConnectionId(relay.ip, port, relay.authTokenId);
        if (iceFallback) {
            iceFallbacks.push({
                connectionId,
                authTokenLength: typeof relay.authToken === 'string' ? relay.authToken.length : 0,
                tokenLength: typeof relay.token === 'string' ? relay.token.length : 0,
                rawTokenLength: relay.rawToken.length
            });
        }
        const otherPort = port === TRUE_WEB_CLIENT_RELAY_PORT ? relay.originalPort : TRUE_WEB_CLIENT_RELAY_PORT;
        infos.push({
            id: connectionId,
            ip: relay.ip,
            port,
            token: relay.token,
            authToken: relay.authToken,
            rawAuthToken: relay.rawAuthToken,
            rawToken: relay.rawToken,
            key: relay.key,
            relayId: relay.relayId,
            name: relay.name || 'unknown',
            authTokenId: relay.authTokenId,
            fallbackPort: otherPort !== port ? otherPort : undefined,
            transport
        });
    }
    return { infos, undialable, iceFallbacks };
}
