import { proto } from '../../Protocol/index.js';
import { generateMessageIDV2 } from '../Utils/generics.js';

// Experimental text / pre-uploaded image channel status, based on the public protocol notes at
// https://github.com/rexxzyid/elaina-baileys/blob/main/EXPERIMENTAL.md
export const sendTextNewsletterStatus = async (sock, jid, content, options = {}) => {
    const text = typeof content?.text === 'string' ? content.text.trim() : '';
    const image = content?.preparedImage;
    const mediaId = String(options.mediaId || '');
    if (!/^\d+@newsletter$/.test(jid) || (image ? (!image.directPath || !image.fileSha256?.length || !mediaId || mediaId.length > 512) : (!text || text.length > 700))) {
        throw Object.assign(new Error('Invalid channel status text or JID'), { code: 'channel_status_invalid' });
    }
    const id = generateMessageIDV2(sock.user?.id);
    const attribution = proto.StatusAttribution?.Type?.NEWSLETTER_STATUS;
    const contextInfo = attribution === undefined ? {} : {
        statusAttributions: [{ type: attribution }],
        featureEligibilities: { canBeReshared: true }
    };
    const message = image ? { imageMessage: { ...image, contextInfo: { ...image.contextInfo, ...contextInfo } } } : { extendedTextMessage: { text, backgroundArgb: 0xff17679e, textArgb: 0xffffffff, font: 0, contextInfo } };
    const bytes = proto.Message.encode(message).finish();
    // Register before sending: the echo may arrive before the transport ACK.
    let echo, timer, resolveEcho;
    const echoed = new Promise(resolve => { resolveEcho = resolve; });
    const onStatus = node => {
        const a = node?.attrs || {};
        if (node?.tag !== 'status' || a.from !== jid || a.id !== id ||
            a.is_sender !== 'true' || !/^\d+$/.test(String(a.server_id || ''))) return;
        echo = node;
        resolveEcho(node);
    };
    sock.ws.on('CB:status', onStatus);
    try {
        const ack = await sock.query({
            tag: 'status',
            attrs: { to: jid, id, type: image ? 'media' : 'text', ...(image ? { media_id: mediaId } : {}) },
            content: [{ tag: 'plaintext', attrs: image ? { mediatype: 'image' } : {}, content: bytes }]
        }, Math.max(1000, Math.min(30000, Number(options.ackTimeoutMs) || 20000)));
        if (ack?.attrs?.error || ack?.attrs?.type === 'error') {
            throw Object.assign(new Error('Channel status rejected'), { code: ack.attrs.error || 'channel_status_rejected' });
        }
        const accepted = ack?.tag === 'ack' && ack?.attrs?.id === id && ack?.attrs?.class === 'status';
        if (options.resolveServerId !== false && !echo) {
            await Promise.race([echoed, new Promise(resolve => {
                timer = setTimeout(resolve, Math.max(1000, Math.min(20000, Number(options.serverIdTimeoutMs) || 8000)));
            })]);
        }
        return { key: { remoteJid: jid, fromMe: true, id },
            newsletterStatusAck: accepted ? ack : undefined,
            newsletterStatusDelivered: echo,
            newsletterStatusServerId: echo?.attrs?.server_id || (accepted && /^\d+$/.test(String(ack.attrs.server_id || '')) ? ack.attrs.server_id : undefined) };
    } finally {
        clearTimeout(timer);
        sock.ws.off('CB:status', onStatus);
    }
};
