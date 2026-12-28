const FIXED_FINGERPRINT = 'sha-256 F9:CA:0C:98:A3:CC:71:D6:42:CE:5A:E2:53:D2:15:20:D3:1B:BA:D8:57:A4:F0:AF:BE:0B:FB:F3:6B:0C:A0:68';
function addRelayCandidate(sdp, ip, port) {
    const candidate = `a=candidate:2 1 udp 2122262783 ${ip} ${port} typ host generation 0 network-cost 5`;
    const endOfCandidates = 'a=end-of-candidates';
    let modified = sdp.replace(/a=candidate:[^\r\n]+\r?\n/g, '');
    modified = modified.replace(/a=end-of-candidates\r?\n?/g, '');
    modified += candidate + '\r\n' + endOfCandidates + '\r\n';
    return modified;
}
/** An ICE username fragment must be 4-256 characters and cannot contain whitespace or controls. */
export function validRelayIceUfrag(value) {
    return typeof value === 'string' && value.length >= 4 && value.length <= 256 && /^[\x21-\x7e]+$/.test(value);
}
/** Prefer the relay auth token, but use its original alternate token if only that fits ICE. */
export function selectRelayIceUfrag(relayInfo) {
    if (validRelayIceUfrag(relayInfo.authToken))
        return relayInfo.authToken;
    if (validRelayIceUfrag(relayInfo.token))
        return relayInfo.token;
    return '';
}
/**
 * Stamps the relay's credentials onto the SDP answer: the selected original token as
 * `ice-ufrag` and its key as `ice-pwd`. Do not truncate or synthesize credentials.
 */
export function modifySdpForRelay(sdp, relayInfo) {
    let modified = sdp;
    modified = modified.replace(/a=setup:actpass/g, 'a=setup:passive');
    const iceUfrag = selectRelayIceUfrag(relayInfo);
    if (!iceUfrag) {
        const length = value => typeof value === 'string' ? value.length : 0;
        const error = new Error(`Invalid relay ICE ufrag (authToken length=${length(relayInfo.authToken)}, token length=${length(relayInfo.token)}; expected 4-256 printable characters)`);
        error.code = 'STONE_VOIP_INVALID_ICE_UFRAG';
        throw error;
    }
    const icePwd = relayInfo.key;
    modified = modified.replace(/a=ice-ufrag:[^\r\n]+/g, () => `a=ice-ufrag:${iceUfrag}`);
    modified = modified.replace(/a=ice-pwd:[^\r\n]+/g, `a=ice-pwd:${icePwd}`);
    modified = modified.replace(/a=fingerprint:[^\r\n]+/g, `a=fingerprint:${FIXED_FINGERPRINT}`);
    modified = modified.replace(/a=max-message-size:[^\r\n]+/g, 'a=max-message-size:1500');
    modified = modified.replace(/a=ice-options:[^\r\n]+\r?\n/g, '');
    modified = addRelayCandidate(modified, relayInfo.ip, relayInfo.port);
    return modified;
}
/** The `ice-ufrag` of a local offer, or `''` without one. */
export function readIceUfrag(sdp) {
    const localUfragMatch = sdp.match(/a=ice-ufrag:([^\r\n]+)/);
    return localUfragMatch?.[1] || '';
}
