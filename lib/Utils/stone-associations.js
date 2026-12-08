import { Boom } from '@hapi/boom';
import { proto } from '../../Protocol/index.js';
const types = proto.MessageAssociation.AssociationType;
const invalid = message => { throw new Boom(message, { statusCode: 400 }); };
/** Vínculo explícito com a mensagem original; não recodifica a mídia. */
export function resolveStoneAssociation(jid, content, options = {}) {
    const association = content?.association;
    if (!association) return;
    if (content.albumParentKey) invalid('Use association ou albumParentKey, não ambos');
    const image = 'image' in content, video = 'video' in content;
    const name = association.type === 'HD' ? (image ? 'HD_IMAGE_DUAL_UPLOAD' : 'HD_VIDEO_DUAL_UPLOAD') : association.type;
    if (typeof name !== 'string' || !Object.hasOwn(types, name) || typeof types[name] !== 'number') invalid('Tipo de associação inválido');
    if ((name.endsWith('_IMAGE_DUAL_UPLOAD') || name === 'MEDIA_POLL') && !image) invalid('A associação exige uma imagem');
    if (name.endsWith('_VIDEO_DUAL_UPLOAD') && !video) invalid('A associação exige um vídeo');
    if (name.endsWith('_DUAL_UPLOAD') && (content.edit || content.viewOnce || options.broadcast || jid.endsWith('@broadcast') || content.ptv || content.gifPlayback)) invalid('HD exige mídia comum');
    const key = association.parent?.key || association.parent;
    if (!key?.id || (key.remoteJid && key.remoteJid !== jid)) invalid('A mensagem original deve pertencer ao mesmo destino');
    return { type: types[name], key: { ...key, remoteJid: jid } };
}
export function applyStoneAssociation(jid, full, association) {
    if (!association) return full;
    const original = full.message;
    const edit = original?.protocolMessage;
    const child = edit?.editedMessage && association.type !== types.MEDIA_ALBUM ? edit.editedMessage : original;
    if (!child) invalid('Conteúdo associado inválido');
    const { messageContextInfo, ...payload } = child;
    const context = { ...messageContextInfo, messageAssociation: { associationType: association.type, parentMessageKey: association.key } };
    let wrapped;
    if (association.type === types.MEDIA_POLL) wrapped = { pollCreationOptionImageMessage: { message: payload }, messageContextInfo: context };
    else if (association.type === types.HD_IMAGE_DUAL_UPLOAD && !jid.endsWith('@newsletter')) wrapped = { associatedChildMessage: { message: payload }, messageContextInfo: context };
    if (wrapped) {
        if (child === original) full.message = wrapped;
        else edit.editedMessage = wrapped;
    } else child.messageContextInfo = context;
    return full;
}
