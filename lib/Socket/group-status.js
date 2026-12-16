// Revogação de uma publicação de status de grupo, distinta da exclusão comum.
export async function revokeGroupStatus(relay, buildMessage, userJid, jid, key) {
    if (typeof jid !== 'string' || !jid.endsWith('@g.us') || key?.remoteJid !== jid ||
        typeof key.id !== 'string' || !key.id.trim() || typeof key.fromMe !== 'boolean') {
        throw new TypeError('Informe a chave original de um status deste grupo');
    }
    if (!key.fromMe && !/^\d+(?::\d+)?@(lid|s\.whatsapp\.net)$/.test(String(key.participant || ''))) {
        throw new TypeError('O status de outro participante exige o identificador original do autor');
    }
    const target = { remoteJid: jid, id: key.id, fromMe: key.fromMe };
    if (key.participant) target.participant = key.participant;
    const payload = { protocolMessage: { key: target, type: 0 } };
    const request = buildMessage(jid, payload, { userJid });
    return relay(jid, request.message, {
        messageId: request.key.id,
        additionalAttributes: { edit: key.fromMe ? '7' : '8' },
        additionalNodes: [{
            tag: 'meta',
            attrs: { is_group_status: 'true', origin: 'group_status' }
        }]
    });
}
