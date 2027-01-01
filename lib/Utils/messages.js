import { Boom } from '@hapi/boom';
import { randomBytes, randomUUID } from 'crypto';
import { promises as fs } from 'fs';
import {} from 'stream';
import { proto } from '../../Protocol/index.js';
import { CALL_AUDIO_PREFIX, CALL_VIDEO_PREFIX, MEDIA_KEYS, URL_REGEX, WA_DEFAULT_EPHEMERAL } from '../Defaults/index.js';
import { WAMessageStatus, WAProto } from '../Types/index.js';
import { isJidBroadcast, isJidGroup, isJidNewsletter, isJidStatusBroadcast, jidNormalizedUser } from '../WABinary/index.js';
import { sha256 } from './crypto.js';
import { generateMessageIDV2, getKeyAuthor, unixTimestampSeconds } from './generics.js';
import { downloadContentFromMessage, encryptedStream, extractImageThumb, generateThumbnail, getStream, toBuffer, getAudioDuration, getAudioWaveform, getRawMediaUploadData } from './messages-media.js';
import { registerChannelUpload, copyChannelUpload } from './stone-newsletter-media.js';
import { prepareStickerPackMessage } from './sticker-pack.js';
import { shouldIncludeReportingToken } from './reporting-utils.js';
import { buildFormNativeFlow, FORM_NATIVE_FLOW, parseFormAnswers } from './forms.js';
import { convertVoiceNote } from './audio.js';
import { buildPaymentButton } from './payments.js';
import { offerParameters, offerFallbackText, locationButton } from './stone-offers.js';
const MIMETYPE_MAP = {
    image: 'image/jpeg',
    video: 'video/mp4',
    document: 'application/pdf',
    audio: 'audio/ogg; codecs=opus',
    sticker: 'image/webp',
    'product-catalog-image': 'image/jpeg'
};
const MessageTypeProto = {
    image: WAProto.Message.ImageMessage,
    video: WAProto.Message.VideoMessage,
    audio: WAProto.Message.AudioMessage,
    sticker: WAProto.Message.StickerMessage,
    document: WAProto.Message.DocumentMessage
};
/**
 * Uses a regex to test whether the string contains a URL, and returns the URL if it does.
 * @param text eg. hello https://google.com
 * @returns the URL, eg. https://google.com
 */
export const extractUrlFromText = (text) => text.match(URL_REGEX)?.[0];
export const generateLinkPreviewIfRequired = async (text, getUrlInfo, logger) => {
    const url = extractUrlFromText(text);
    if (!!getUrlInfo && url) {
        try {
            const urlInfo = await getUrlInfo(url);
            return urlInfo;
        }
        catch (error) {
            // ignore if fails
            logger?.warn({ trace: error.stack }, 'url generation failed');
        }
    }
};
const assertColor = async (color) => {
    let assertedColor;
    if (typeof color === 'number') {
        assertedColor = color > 0 ? color : 0xffffffff + Number(color) + 1;
    }
    else {
        let hex = color.trim().replace('#', '');
        if (hex.length <= 6) {
            hex = 'FF' + hex.padStart(6, '0');
        }
        assertedColor = parseInt(hex, 16);
        return assertedColor;
    }
};
export const prepareWAMessageMedia = async (message, options) => {
    const logger = options.logger;
    let mediaType;
    for (const key of MEDIA_KEYS) {
        if (key in message) {
            mediaType = key;
        }
    }
    if (!mediaType) {
        throw new Boom('Invalid media type', { statusCode: 400 });
    }
    const { convertAudio, previewImage, ...fields } = message;
    const uploadData = {
        ...fields,
        media: message[mediaType]
    };
    delete uploadData[mediaType];
    const convertsVoice = mediaType === 'audio' && uploadData.ptt === true && convertAudio === true;
    if (convertsVoice) {
        uploadData.media = await convertVoiceNote(uploadData.media, options.options);
        uploadData.mimetype = MIMETYPE_MAP.audio;
    }
    if (mediaType === 'document' && previewImage && uploadData.jpegThumbnail === undefined) {
        // Sem a prévia o documento ainda é enviado.
        try {
            const image = Buffer.isBuffer(previewImage) ? previewImage : await toBuffer((await getStream(previewImage, options.options)).stream);
            uploadData.jpegThumbnail = (await extractImageThumb(image, 300)).buffer;
        } catch (error) { logger?.warn({ error }, 'failed to make the preview of the document'); }
    }
    // check if cacheable + generate cache key
    const isNewsletter = !!options.jid && isJidNewsletter(options.jid);
    const cacheableKey = !isNewsletter && typeof uploadData.media === 'object' &&
        'url' in uploadData.media &&
        !!uploadData.media.url &&
        !!options.mediaCache &&
        mediaType + ':' + uploadData.media.url.toString();
    if (mediaType === 'document' && !uploadData.fileName) {
        uploadData.fileName = 'file';
    }
    if (!uploadData.mimetype) {
        uploadData.mimetype = MIMETYPE_MAP[mediaType];
    }
    if (cacheableKey) {
        const mediaBuff = await options.mediaCache.get(cacheableKey);
        if (mediaBuff) {
            logger?.debug({ cacheableKey }, 'got media cache hit');
            const obj = proto.Message.decode(mediaBuff);
            const key = `${mediaType}Message`;
            Object.assign(obj[key], { ...uploadData, media: undefined });
            return obj;
        }
    }
    if (isNewsletter) {
        logger?.info({ key: cacheableKey }, 'Preparing raw media for newsletter');
        const { filePath, fileSha256, fileLength } = await getRawMediaUploadData(uploadData.media, options.mediaTypeOverride || mediaType, logger);
        const uploadType = mediaType === 'video' ? (uploadData.ptv ? 'ptv' : uploadData.gifPlayback ? 'gif' : 'video') : mediaType === 'audio' && uploadData.ptt ? 'ptt' : mediaType;
        let uploaded;
        try {
            uploaded = await options.upload(filePath, { fileEncSha256B64: fileSha256.toString('base64'), mediaType: uploadType, timeoutMs: options.mediaUploadTimeoutMs, newsletter: true });
        } finally {
            await fs.unlink(filePath).catch(() => {});
        }
        const { mediaUrl, directPath, handle } = uploaded;
        const obj = WAProto.Message.fromObject({
            // todo: add more support here
            [`${mediaType}Message`]: MessageTypeProto[mediaType].fromObject({
                url: mediaUrl,
                directPath,
                fileSha256,
                fileLength,
                ...uploadData,
                media: undefined
            })
        });
        if (uploadData.ptv) {
            obj.ptvMessage = obj.videoMessage;
            delete obj.videoMessage;
        }
        if (obj.stickerMessage) {
            obj.stickerMessage.stickerSentTs = Date.now();
        }
        registerChannelUpload(obj, handle);
        return obj;
    }
    const requiresDurationComputation = mediaType === 'audio' && typeof uploadData.seconds === 'undefined';
    const requiresThumbnailComputation = (mediaType === 'image' || mediaType === 'video') && typeof uploadData['jpegThumbnail'] === 'undefined';
    const requiresWaveformProcessing = mediaType === 'audio' && uploadData.ptt === true && typeof uploadData.waveform === 'undefined';
    const requiresAudioBackground = options.backgroundColor && mediaType === 'audio' && uploadData.ptt === true;
    const requiresOriginalForSomeProcessing = requiresDurationComputation || requiresThumbnailComputation;
    const { mediaKey, encFilePath, originalFilePath, fileEncSha256, fileSha256, fileLength } = await encryptedStream(uploadData.media, options.mediaTypeOverride || mediaType, {
        logger,
        saveOriginalFileIfRequired: requiresOriginalForSomeProcessing,
        opts: options.options
    });
    const fileEncSha256B64 = fileEncSha256.toString('base64');
    const [{ mediaUrl, directPath }] = await Promise.all([
        (async () => {
            const result = await options.upload(encFilePath, {
                fileEncSha256B64,
                mediaType,
                timeoutMs: options.mediaUploadTimeoutMs
            });
            logger?.debug({ mediaType, cacheableKey }, 'uploaded media');
            return result;
        })(),
        (async () => {
            try {
                if (requiresThumbnailComputation) {
                    const { thumbnail, originalImageDimensions } = await generateThumbnail(originalFilePath, mediaType, options);
                    uploadData.jpegThumbnail = thumbnail;
                    if (!uploadData.width && originalImageDimensions) {
                        uploadData.width = originalImageDimensions.width;
                        uploadData.height = originalImageDimensions.height;
                        logger?.debug('set dimensions');
                    }
                    logger?.debug('generated thumbnail');
                }
                if (requiresDurationComputation) {
                    uploadData.seconds = await getAudioDuration(originalFilePath);
                    logger?.debug('computed audio duration');
                }
                if (requiresWaveformProcessing) {
                    uploadData.waveform = await getAudioWaveform(originalFilePath, logger);
                    logger?.debug('processed waveform');
                }
                if (requiresAudioBackground) {
                    uploadData.backgroundArgb = await assertColor(options.backgroundColor);
                    logger?.debug('computed backgroundColor audio status');
                }
            }
            catch (error) {
                logger?.warn({ trace: error.stack }, 'failed to obtain extra info');
            }
        })()
    ]).finally(async () => {
        try {
            await fs.unlink(encFilePath);
            if (originalFilePath) {
                await fs.unlink(originalFilePath);
            }
            logger?.debug('removed tmp files');
        }
        catch (error) {
            logger?.warn('failed to remove tmp file');
        }
    });
    const obj = WAProto.Message.fromObject({
        [`${mediaType}Message`]: MessageTypeProto[mediaType].fromObject({
            url: mediaUrl,
            directPath,
            mediaKey,
            fileEncSha256,
            fileSha256,
            fileLength,
            mediaKeyTimestamp: unixTimestampSeconds(),
            ...uploadData,
            media: undefined
        })
    });
    if (uploadData.ptv) {
        obj.ptvMessage = obj.videoMessage;
        delete obj.videoMessage;
    }
    if (cacheableKey) {
        logger?.debug({ cacheableKey }, 'set cache');
        await options.mediaCache.set(cacheableKey, WAProto.Message.encode(obj).finish());
    }
    return obj;
};
export const prepareDisappearingMessageSettingContent = (ephemeralExpiration) => {
    ephemeralExpiration = ephemeralExpiration || 0;
    const content = {
        ephemeralMessage: {
            message: {
                protocolMessage: {
                    type: WAProto.Message.ProtocolMessage.Type.EPHEMERAL_SETTING,
                    ephemeralExpiration
                }
            }
        }
    };
    return WAProto.Message.fromObject(content);
};
/**
 * Generate forwarded message content like WA does
 * @param message the message to forward
 * @param options.forceForward will show the message as forwarded even if it is from you
 */
export const generateForwardMessageContent = (message, forceForward) => {
    let content = message.message;
    if (!content) {
        throw new Boom('no content in message', { statusCode: 400 });
    }
    // hacky copy
    content = normalizeMessageContent(content);
    content = proto.Message.decode(proto.Message.encode(content).finish());
    let key = Object.keys(content)[0];
    let score = content?.[key]?.contextInfo?.forwardingScore || 0;
    score += message.key.fromMe && !forceForward ? 0 : 1;
    if (key === 'conversation') {
        content.extendedTextMessage = { text: content[key] };
        delete content.conversation;
        key = 'extendedTextMessage';
    }
    const key_ = content?.[key];
    if (score > 0) {
        key_.contextInfo = { forwardingScore: score, isForwarded: true };
    }
    else {
        key_.contextInfo = {};
    }
    return content;
};
export const hasNonNullishProperty = (message, key) => {
    return (typeof message === 'object' &&
        message !== null &&
        key in message &&
        message[key] !== null &&
        message[key] !== undefined);
};
function hasOptionalProperty(obj, key) {
    return typeof obj === 'object' && obj !== null && key in obj && obj[key] !== null;
}

/**
 * Prepara uma mensagem de botoes tradicional, incluindo miniatura de localizacao.
 * Aceita tanto { buttonId, buttonText } quanto { id, text }.
 */
export const normalizeButtonsMessage = (bm = {}) => {
    const out = { ...bm };
    if (Array.isArray(out.buttons)) {
        out.buttons = out.buttons.map((button, index) => {
            const b = button || {};
            if (b.buttonId && b.buttonText) {
                return { type: 1, ...b };
            }
            return {
                buttonId: b.buttonId || b.id || `btn_${index + 1}`,
                buttonText: { displayText: b.text || b.displayText || b.buttonText?.displayText || `Botão ${index + 1}` },
                type: 1
            };
        });
    }
    if (out.locationMessage && out.headerType === undefined) {
        out.headerType = WAProto.Message.ButtonsMessage.HeaderType.LOCATION;
    }
    if (out.image && !out.locationMessage) {
        out.locationMessage = {
            degreesLatitude: 0,
            degreesLongitude: 0,
            name: out.title || '',
            address: out.subtitle || '',
            jpegThumbnail: Buffer.isBuffer(out.image)
                ? out.image
                : out.image instanceof Uint8Array
                    ? Buffer.from(out.image)
                    : Buffer.alloc(0)
        };
        out.headerType = WAProto.Message.ButtonsMessage.HeaderType.LOCATION;
        delete out.image;
        delete out.title;
        delete out.subtitle;
    }
    return out;
};

/**
 * Envia conteudo interativo com a mesma assinatura de client.sendMessage.
 * 'quote' e um apelido para a opcao nativa 'quoted'.
 * 'mentions' pertence ao conteudo da mensagem, nao as opcoes do envio.
 */
export const sendInteractiveMessage = (client, jid, content, options = {}) => {
    const message = { ...content };
    if (message.buttonsMessage) {
        message.buttonsMessage = normalizeButtonsMessage(message.buttonsMessage);
    }
    const { quote, quoted, mentions, ...rest } = options;
    if (Array.isArray(mentions) && mentions.length) {
        message.mentions = [...new Set([...(message.mentions || []), ...mentions])];
    }
    return client.sendMessage(jid, message, {
        ...rest,
        ...(quoted || quote ? { quoted: quoted || quote } : {})
    });
};

const normalizeInteractiveName = (name = '') => {
    const value = String(name || '').toLowerCase();
    if (value === 'url' || value === 'link')
        return 'cta_url';
    if (value === 'copy' || value === 'copiar')
        return 'cta_copy';
    if (value === 'call' || value === 'ligar')
        return 'cta_call';
    if (value === 'list' || value === 'lista')
        return 'single_select';
    return value || 'quick_reply';
};
const required = (value, field) => {
    if (typeof value !== 'string' || !value.trim()) throw new Boom(`Informe ${field} no botão`, { statusCode: 400 });
    return value.trim();
};
const businessPhone = value => {
    // O link do catálogo usa este número: LID ou JID abriria uma página inexistente.
    const phone = required(value, 'businessPhoneNumber').replace(/^\+/, '');
    if (!/^\d+$/.test(phone)) throw new Boom('businessPhoneNumber deve ter só os dígitos do número', { statusCode: 400 });
    return phone;
};
const BUSINESS_BUTTONS = {
    __proto__: null,
    cta_catalog: b => ({
        business_phone_number: businessPhone(b.businessPhoneNumber),
        ...(b.productId !== undefined ? { catalog_product_id: required(b.productId, 'productId') } : {}),
        ...(b.text !== undefined ? { display_text: required(b.text, 'text') } : {})
    }),
    catalog_message: b => ({
        business_phone_number: businessPhone(b.businessPhoneNumber),
        ...(b.thumbnailProductRetailerId !== undefined ? { thumbnail_product_retailer_id: required(b.thumbnailProductRetailerId, 'thumbnailProductRetailerId') } : {})
    }),
    galaxy_message: b => {
        const flow_id = required(b.flowId, 'flowId'), flow_message_version = b.flowMessageVersion === undefined ? '3' : required(b.flowMessageVersion, 'flowMessageVersion');
        if (!/^\d+$/.test(flow_id) || !/^\d+$/.test(flow_message_version) || Number(flow_message_version) < 3) {
            throw new Boom('flowId deve ter só dígitos e flowMessageVersion deve ser 3 ou maior', { statusCode: 400 });
        }
        return {
            flow_cta: required(b.text, 'text'), flow_id, flow_message_version,
            flow_token: b.flowToken === undefined ? randomUUID() : required(b.flowToken, 'flowToken'),
            flow_action: b.flowAction ?? 'navigate',
            ...(b.flowActionPayload !== undefined ? { flow_action_payload: b.flowActionPayload } : {}),
            ...(b.mode !== undefined ? { mode: b.mode } : {}),
            ...(b.flowName !== undefined ? { flow_name: b.flowName } : {})
        };
    }
};
const PAYMENT_BUTTON_TYPES = new Set(['pix_key', 'review_and_pay', 'order_status', 'payment_request', 'payment_reminder']);
const mapInteractiveButton = (button = {}, index = 0) => {
    if (PAYMENT_BUTTON_TYPES.has(button?.type)) {
        const { name, params } = buildPaymentButton(button);
        return { name, buttonParamsJson: JSON.stringify(params) };
    }
    if (button?.name && button?.buttonParamsJson) {
        return {
            name: normalizeInteractiveName(button.name),
            buttonParamsJson: typeof button.buttonParamsJson === 'string'
                ? button.buttonParamsJson
                : JSON.stringify(button.buttonParamsJson)
        };
    }
    if (BUSINESS_BUTTONS[button?.type]) return { name: button.type, buttonParamsJson: JSON.stringify(BUSINESS_BUTTONS[button.type](button)) };
    const type = normalizeInteractiveName(button?.type || button?.name || 'quick_reply');
    const displayText = button?.texto || button?.text || button?.displayText || button?.buttonText?.displayText || button?.title || `Botão ${index + 1}`;
    let params;
    if (type === 'send_location') return locationButton(displayText);
    if (type === 'cta_url') {
        params = { display_text: displayText, url: button?.url || button?.link || '', ...(button?.webview ? { webview_interaction: true } : {}) };
    }
    else if (type === 'cta_copy') {
        params = { display_text: displayText, copy_code: button?.copy_code || button?.copyCode || button?.code || button?.codigo || '' };
    }
    else if (type === 'cta_call') {
        params = { display_text: displayText, phone_number: button?.phone_number || button?.phoneNumber || button?.numero || '' };
    }
    else if (type === 'single_select') {
        params = {
            title: button?.title || displayText,
            sections: Array.isArray(button?.sections) ? button.sections : []
        };
    }
    else {
        params = {
            display_text: displayText,
            id: button?.id || button?.buttonId || `btn_${index + 1}`
        };
    }
    return { name: type, buttonParamsJson: JSON.stringify(params) };
};
const createInteractiveContent = async (message, options) => {
    const source = typeof message.interactive === 'object'
        ? { ...message, ...message.interactive }
        : message;
    if (source.cards !== undefined) {
        if (!Array.isArray(source.cards) || source.cards.length < 2 || source.cards.length > 10) {
            throw new TypeError('Carrossel requer de 2 a 10 cards');
        }
        const cards = [];
        for (const card of source.cards) {
            if (!card || typeof card !== 'object' || card.cards !== undefined ||
                (!card.image && !card.video) || !Array.isArray(card.buttons) ||
                card.buttons.length < 1 || card.buttons.length > 3) {
                throw new TypeError('Card requer mídia e 1 a 3 botões');
            }
            const result = await createInteractiveContent({ interactive: { ...card, text: card.body || card.text || card.caption || '' } }, options);
            cards.push(result.interactiveMessage);
        }
        return { interactiveMessage: proto.Message.InteractiveMessage.create({
            body: { text: source.text || source.caption || '' },
            ...(source.footer ? { footer: { text: source.footer } } : {}),
            carouselMessage: { cards, messageVersion: 1, carouselCardType: 1 }
        }) };
    }
    const rawButtons = Array.isArray(source.interactiveButtons)
        ? source.interactiveButtons
        : Array.isArray(source.buttons)
            ? source.buttons
            : [];
    if (source.form && (rawButtons.length || source.limitedTimeOffer || source.messageParamsJson)) {
        throw new Boom('Formulário não aceita outros botões, oferta ou messageParamsJson', { statusCode: 400 });
    }
    const form = source.form ? buildFormNativeFlow(source.form) : undefined;
    const buttons = form ? form.buttons : rawButtons.map(mapInteractiveButton);
    const offer = source.limitedTimeOffer;
    const flowParams = offer === undefined ? (source.messageParamsJson || '{}') : offerParameters(offer, source.messageParamsJson || '{}');
    const mediaType = source.image ? 'image' : source.video ? 'video' : source.document ? 'document' : null;
    let media = {};
    if (mediaType) {
        const mediaPayload = { [mediaType]: source[mediaType] };
        for (const key of ['mimetype', 'fileName', 'gifPlayback', 'jpegThumbnail', 'width', 'height']) {
            if (source[key] !== undefined)
                mediaPayload[key] = source[key];
        }
        media = await prepareWAMessageMedia(mediaPayload, options);
        // Native form cards render media captions on clients that hide the body.
        if (mediaType === 'image' && buttons[0]?.name === 'form_message' && source.caption && media.imageMessage) {
            media.imageMessage.caption = source.caption;
        }
    }
    const mentions = Array.isArray(source.mentions) ? source.mentions : [];
    const contextInfo = {
        ...(source.contextInfo || {}),
        ...(mentions.length ? { mentionedJid: mentions } : {}),
        ...(source.mentionAll ? { nonJidMentions: 1 } : {})
    };
    const header = {
        title: source.title || '',
        subtitle: source.subtitle || '',
        hasMediaAttachment: !!mediaType,
        ...media
    };
    const interactiveMessage = proto.Message.InteractiveMessage.create({
        contextInfo: Object.keys(contextInfo).length ? contextInfo : undefined,
        header: mediaType || source.title || source.subtitle
            ? proto.Message.InteractiveMessage.Header.create(header)
            : undefined,
        body: proto.Message.InteractiveMessage.Body.create({
            text: offer === undefined ? (source.text || source.caption || (typeof source.body === 'string' ? source.body : '')) : offerFallbackText(source.text || source.caption || '', offer)
        }),
        footer: source.footer || source.footerText
            ? proto.Message.InteractiveMessage.Footer.create({ text: source.footer || source.footerText })
            : undefined,
        nativeFlowMessage: form ? proto.Message.InteractiveMessage.NativeFlowMessage.create(form) : proto.Message.InteractiveMessage.NativeFlowMessage.create({
            buttons,
            messageParamsJson: flowParams,
            ...(source.messageVersion == null ? (offer === undefined ? {} : { messageVersion: 1 }) : { messageVersion: source.messageVersion })
        })
    });
    // Native payment flows carry a message secret, as expected by the WhatsApp client.
    const isPaymentInfo = buttons.some(button => button.name === 'payment_info');
    return {
        interactiveMessage,
        ...(isPaymentInfo ? { messageContextInfo: { messageSecret: randomBytes(32) } } : {})
    };
};
const buildCaptionEdit = ({ key, mediaType, caption } = {}) => {
    if (!key?.id || !key.fromMe) throw new Boom('editCaption só edita uma mensagem enviada por você', { statusCode: 400 });
    if (typeof caption !== 'string' || !caption.trim()) throw new Boom('Informe a nova legenda', { statusCode: 400 });
    if (!['image', 'video', 'document'].includes(mediaType)) throw new Boom('mediaType deve ser image, video ou document', { statusCode: 400 });
    return { [`${mediaType}Message`]: { caption } };
};
const prepareStickerReaction = async ({ key, ...sticker }, options) => {
    const jid = options.jid || key?.remoteJid;
    if (jid && (isJidNewsletter(jid) || isJidBroadcast(jid))) {
        throw new Boom('Reação com figurinha só funciona em conversas e grupos', { statusCode: 400 });
    }
    if (!key?.id || !sticker.sticker) {
        throw new Boom('Informe a figurinha e a key da mensagem para reagir', { statusCode: 400 });
    }
    const remoteJid = key.remoteJid || jid;
    // No privado a conversa pode vir por LID ou número; só no grupo dá para saber que são diferentes.
    if (jid && remoteJid !== jid && (isJidGroup(jid) || isJidGroup(remoteJid))) {
        throw new Boom('A reação precisa ir para a conversa da mensagem original', { statusCode: 400 });
    }
    if (jid && isJidGroup(jid) && !key.fromMe && !key.participant) {
        throw new Boom('Em grupo, a key da mensagem precisa do participant', { statusCode: 400 });
    }
    const content = await prepareWAMessageMedia(sticker, options);
    return {
        ...content,
        messageContextInfo: {
            messageAssociation: {
                associationType: WAProto.MessageAssociation.AssociationType.STICKER_ANNOTATION,
                parentMessageKey: {
                    remoteJid,
                    fromMe: !!key.fromMe,
                    id: key.id,
                    ...(key.participant ? { participant: jidNormalizedUser(key.participant) } : {})
                }
            }
        }
    };
};
/** Lê uma figurinha usada como reação: devolve `{ key, sticker }`, ou `undefined` em outras mensagens. */
export const getStickerReaction = (message) => {
    const content = normalizeMessageContent(message);
    const association = content?.messageContextInfo?.messageAssociation ?? message?.messageContextInfo?.messageAssociation;
    const sticker = content?.stickerMessage;
    if (!sticker || !association?.parentMessageKey ||
        association.associationType !== WAProto.MessageAssociation.AssociationType.STICKER_ANNOTATION) return undefined;
    return { key: association.parentMessageKey, sticker };
};
/** Lê as respostas de um formulário: `{ idDaPergunta: resposta }`, ou `undefined` em outras mensagens. */
export const getFormAnswers = (message) => {
    const flow = normalizeMessageContent(message?.key && message.message ? message.message : message)?.interactiveResponseMessage?.nativeFlowResponseMessage;
    if (flow?.name !== FORM_NATIVE_FLOW || !flow.paramsJson) return undefined;
    try { return parseFormAnswers(JSON.parse(flow.paramsJson)); }
    catch { return undefined; }
};
export const generateWAMessageContent = async (message, options) => {
    var _a, _b;
    let m = {};
    if (hasNonNullishProperty(message, 'stickerPack')) {
        m.stickerPackMessage = await prepareStickerPackMessage(message.stickerPack, options);
    }
    else if (hasNonNullishProperty(message, 'replyButtons')) {
        const source = message.replyButtons;
        if (!source || typeof source !== 'object' || !Array.isArray(source.buttons) || source.buttons.length < 1 || source.buttons.length > 3) {
            throw new Boom('replyButtons requer de um a três botões', { statusCode: 400 });
        }
        const header = source.header || {};
        const buttons = source.buttons.map(button => {
            const id = button.id ?? button.buttonId;
            const title = button.text ?? button.buttonText?.displayText;
            if (typeof id !== 'string' || !id.trim() || typeof title !== 'string' || !title.trim()) throw new Boom('Botão precisa de id e texto', { statusCode: 400 });
            return { name: 'quick_reply', buttonParamsJson: JSON.stringify({display_text:title,id}) };
        });
        m = await createInteractiveContent({ interactive: { ...header, text: source.text || '', footer: source.footer, buttons, mentions: message.mentions, contextInfo: message.contextInfo } }, options);
    }
    else if (hasOptionalProperty(message, 'buttonsMessage') && !!message.buttonsMessage) {
        m = { buttonsMessage: WAProto.Message.ButtonsMessage.create(normalizeButtonsMessage(message.buttonsMessage)) };
    }
    else if (hasOptionalProperty(message, 'interactive') && !!message.interactive) {
        m = await createInteractiveContent(message, options);
    }
    else if (hasNonNullishProperty(message, 'text')) {
        const extContent = { text: message.text };
        let urlInfo = message.linkPreview;
        if (typeof urlInfo === 'undefined') {
            urlInfo = await generateLinkPreviewIfRequired(message.text, options.getUrlInfo, options.logger);
        }
        if (urlInfo) {
            extContent.matchedText = urlInfo['matched-text'];
            extContent.jpegThumbnail = urlInfo.jpegThumbnail;
            extContent.description = urlInfo.description;
            extContent.title = urlInfo.title;
            extContent.previewType = 0;
            const img = urlInfo.highQualityThumbnail;
            if (img) {
                extContent.thumbnailDirectPath = img.directPath;
                extContent.mediaKey = img.mediaKey;
                extContent.mediaKeyTimestamp = img.mediaKeyTimestamp;
                extContent.thumbnailWidth = img.width;
                extContent.thumbnailHeight = img.height;
                extContent.thumbnailSha256 = img.fileSha256;
                extContent.thumbnailEncSha256 = img.fileEncSha256;
            }
        }
        if (options.backgroundColor) {
            extContent.backgroundArgb = await assertColor(options.backgroundColor);
        }
        if (options.font) {
            extContent.font = options.font;
        }
        m.extendedTextMessage = extContent;
    }
    else if (hasNonNullishProperty(message, 'contacts')) {
        const contactLen = message.contacts.contacts.length;
        if (!contactLen) {
            throw new Boom('require atleast 1 contact', { statusCode: 400 });
        }
        if (contactLen === 1) {
            m.contactMessage = WAProto.Message.ContactMessage.create(message.contacts.contacts[0]);
        }
        else {
            m.contactsArrayMessage = WAProto.Message.ContactsArrayMessage.create(message.contacts);
        }
    }
    else if (hasNonNullishProperty(message, 'location')) {
        m.locationMessage = WAProto.Message.LocationMessage.create(message.location);
    }
    else if (hasNonNullishProperty(message, 'react')) {
        if (!message.react.senderTimestampMs) {
            message.react.senderTimestampMs = Date.now();
        }
        m.reactionMessage = WAProto.Message.ReactionMessage.create(message.react);
    }
    else if (hasNonNullishProperty(message, 'editCaption')) {
        m = buildCaptionEdit(message.editCaption);
    }
    else if (hasNonNullishProperty(message, 'stickerReaction')) {
        m = await prepareStickerReaction(message.stickerReaction, options);
    }
    else if (hasNonNullishProperty(message, 'delete')) {
        m.protocolMessage = {
            key: message.delete,
            type: WAProto.Message.ProtocolMessage.Type.REVOKE
        };
    }
    else if (hasNonNullishProperty(message, 'forward')) {
        m = generateForwardMessageContent(message.forward, message.force);
    }
    else if (hasNonNullishProperty(message, 'disappearingMessagesInChat')) {
        const exp = typeof message.disappearingMessagesInChat === 'boolean'
            ? message.disappearingMessagesInChat
                ? WA_DEFAULT_EPHEMERAL
                : 0
            : message.disappearingMessagesInChat;
        m = prepareDisappearingMessageSettingContent(exp);
    }
    else if (hasNonNullishProperty(message, 'groupInvite')) {
        m.groupInviteMessage = {};
        m.groupInviteMessage.inviteCode = message.groupInvite.inviteCode;
        m.groupInviteMessage.inviteExpiration = message.groupInvite.inviteExpiration;
        m.groupInviteMessage.caption = message.groupInvite.text;
        m.groupInviteMessage.groupJid = message.groupInvite.jid;
        m.groupInviteMessage.groupName = message.groupInvite.subject;
        //TODO: use built-in interface and get disappearing mode info etc.
        //TODO: cache / use store!?
        if (options.getProfilePicUrl) {
            const pfpUrl = await options.getProfilePicUrl(message.groupInvite.jid, 'preview');
            if (pfpUrl) {
                const resp = await fetch(pfpUrl, { method: 'GET', dispatcher: options?.options?.dispatcher });
                if (resp.ok) {
                    const buf = Buffer.from(await resp.arrayBuffer());
                    m.groupInviteMessage.jpegThumbnail = buf;
                }
            }
        }
    }
    else if (hasNonNullishProperty(message, 'pin')) {
        m.pinInChatMessage = {};
        m.messageContextInfo = {};
        m.pinInChatMessage.key = message.pin;
        m.pinInChatMessage.type = message.type;
        m.pinInChatMessage.senderTimestampMs = Date.now();
        m.messageContextInfo.messageAddOnDurationInSecs = message.type === 1 ? message.time || 86400 : 0;
    }
    else if (hasNonNullishProperty(message, 'buttonReply')) {
        switch (message.type) {
            case 'template':
                m.templateButtonReplyMessage = {
                    selectedDisplayText: message.buttonReply.displayText,
                    selectedId: message.buttonReply.id,
                    selectedIndex: message.buttonReply.index
                };
                break;
            case 'plain':
                m.buttonsResponseMessage = {
                    selectedButtonId: message.buttonReply.id,
                    selectedDisplayText: message.buttonReply.displayText,
                    type: proto.Message.ButtonsResponseMessage.Type.DISPLAY_TEXT
                };
                break;
        }
    }
    else if (hasOptionalProperty(message, 'ptv') && message.ptv && !isJidNewsletter(options.jid)) {
        const { videoMessage } = await prepareWAMessageMedia({ video: message.video }, options);
        m.ptvMessage = videoMessage;
    }
    else if (hasNonNullishProperty(message, 'product')) {
        const { imageMessage } = await prepareWAMessageMedia({ image: message.product.productImage }, options);
        m.productMessage = WAProto.Message.ProductMessage.create({
            ...message,
            product: {
                ...message.product,
                productImage: imageMessage
            }
        });
    }
    else if (hasNonNullishProperty(message, 'listReply')) {
        m.listResponseMessage = { ...message.listReply };
    }
    else if (hasNonNullishProperty(message, 'event')) {
        m.eventMessage = {};
        const startTime = Math.floor(message.event.startDate.getTime() / 1000);
        if (message.event.call && options.getCallLink) {
            const token = await options.getCallLink(message.event.call, { startTime });
            m.eventMessage.joinLink = (message.event.call === 'audio' ? CALL_AUDIO_PREFIX : CALL_VIDEO_PREFIX) + token;
        }
        m.messageContextInfo = {
            // encKey
            messageSecret: message.event.messageSecret || randomBytes(32)
        };
        m.eventMessage.name = message.event.name;
        m.eventMessage.description = message.event.description;
        m.eventMessage.startTime = startTime;
        m.eventMessage.endTime = message.event.endDate ? message.event.endDate.getTime() / 1000 : undefined;
        m.eventMessage.isCanceled = message.event.isCancelled ?? false;
        m.eventMessage.extraGuestsAllowed = message.event.extraGuestsAllowed;
        m.eventMessage.isScheduleCall = message.event.isScheduleCall ?? false;
        m.eventMessage.location = message.event.location;
    }
    else if (hasNonNullishProperty(message, 'poll')) {
        const { correctAnswer, allowAddOption, hideParticipantName } = message.poll;
        const isQuiz = typeof correctAnswer === 'string';
        (_a = message.poll).selectableCount || (_a.selectableCount = isQuiz ? 1 : 0);
        (_b = message.poll).toAnnouncementGroup || (_b.toAnnouncementGroup = false);
        if (!Array.isArray(message.poll.values)) {
            throw new Boom('Invalid poll values', { statusCode: 400 });
        }
        if (message.poll.selectableCount < 0 || message.poll.selectableCount > message.poll.values.length) {
            throw new Boom(`poll.selectableCount in poll should be >= 0 and <= ${message.poll.values.length}`, {
                statusCode: 400
            });
        }
        if (isQuiz && !message.poll.values.includes(correctAnswer)) {
            throw new Boom('poll.correctAnswer precisa ser uma das opções', { statusCode: 400 });
        }
        if (isQuiz && (message.poll.selectableCount !== 1 || allowAddOption)) {
            throw new Boom('Quiz aceita uma resposta só e não permite adicionar opções', { statusCode: 400 });
        }
        m.messageContextInfo = {
            // encKey
            messageSecret: message.poll.messageSecret || randomBytes(32)
        };
        const { contentType, optionImageHashes } = message.poll;
        if (contentType !== undefined && !['TEXT', 'IMAGE'].includes(contentType)) {
            throw new Boom('Tipo de enquete inválido', { statusCode: 400 });
        }
        if ((contentType === 'IMAGE' || optionImageHashes !== undefined) &&
            (contentType !== 'IMAGE' || !Array.isArray(optionImageHashes) ||
             optionImageHashes.length !== message.poll.values.length ||
             optionImageHashes.some(hash => !(hash instanceof Uint8Array) || hash.length !== 32))) {
            throw new Boom('Informe um SHA-256 de cada imagem da enquete', { statusCode: 400 });
        }
        const pollCreationMessage = {
            name: message.poll.name,
            selectableOptionsCount: message.poll.selectableCount,
            ...(allowAddOption ? { allowAddOption: true } : {}),
            ...(hideParticipantName ? { hideParticipantName: true } : {}),
            ...(contentType ? { pollContentType: proto.Message.PollContentType[contentType] } : {}),
            options: message.poll.values.map((optionName, index) => {
                const hash = optionImageHashes?.[index];
                if (!hash) return { optionName };
                const nameHash = sha256(Buffer.from(optionName)).toString('hex');
                return { optionName, optionHash: sha256(Buffer.from(nameHash + Buffer.from(hash).toString('base64'))).toString('hex') };
            })
        };
        if (isQuiz) {
            pollCreationMessage.pollType = proto.Message.PollType.QUIZ;
            pollCreationMessage.correctAnswer = { ...pollCreationMessage.options.find(({ optionName }) => optionName === correctAnswer) };
        }
        if (message.poll.toAnnouncementGroup) {
            // poll v2 is for community announcement groups (single select and multiple)
            m.pollCreationMessageV2 = pollCreationMessage;
        }
        else if (allowAddOption || hideParticipantName) {
            m.pollCreationMessageV6 = pollCreationMessage;
        }
        else {
            if (message.poll.selectableCount === 1 || contentType === 'IMAGE') {
                //poll v3 is for single select polls
                m.pollCreationMessageV3 = pollCreationMessage;
            }
            else {
                // poll for multiple choice polls
                m.pollCreationMessage = pollCreationMessage;
            }
        }
    }
    else if (hasNonNullishProperty(message, 'album')) {
        m.albumMessage = {
            expectedImageCount: message.album.expectedImageCount,
            expectedVideoCount: message.album.expectedVideoCount
        };
    }
    else if (hasNonNullishProperty(message, 'sharePhoneNumber')) {
        m.protocolMessage = {
            type: proto.Message.ProtocolMessage.Type.SHARE_PHONE_NUMBER
        };
    }
    else if (hasNonNullishProperty(message, 'requestPhoneNumber')) {
        m.requestPhoneNumberMessage = {};
    }
    else if (hasNonNullishProperty(message, 'limitSharing')) {
        m.protocolMessage = {
            type: proto.Message.ProtocolMessage.Type.LIMIT_SHARING,
            limitSharing: {
                sharingLimited: message.limitSharing === true,
                trigger: 1,
                limitSharingSettingTimestamp: Date.now(),
                initiatedByMe: true
            }
        };
    }
    else {
        m = await prepareWAMessageMedia(message, options);
    }
    if (!(hasOptionalProperty(message, 'interactive') && !!message.interactive) &&
        !(hasOptionalProperty(message, 'buttonsMessage') && !!message.buttonsMessage) &&
        hasOptionalProperty(message, 'buttons') && Array.isArray(message.buttons) && message.buttons.length) {
        const HeaderType = WAProto.Message.ButtonsMessage.HeaderType;
        const ButtonType = WAProto.Message.ButtonsMessage.Button.Type;
        const buttonsMessage = {
            buttons: message.buttons.map((b) => ({
                buttonId: b.buttonId || b.id || '',
                buttonText: b.buttonText || { displayText: b.displayText || b.text || '' },
                type: b.type || ButtonType.RESPONSE
            }))
        };
        if (hasOptionalProperty(message, 'text') && message.text) {
            buttonsMessage.contentText = message.text;
            buttonsMessage.headerType = HeaderType.EMPTY;
        }
        else {
            if (hasOptionalProperty(message, 'caption') && message.caption) {
                buttonsMessage.contentText = message.caption;
            }
            const mediaType = Object.keys(m)[0]?.replace('Message', '').toUpperCase();
            buttonsMessage.headerType = HeaderType[mediaType] || HeaderType.EMPTY;
            Object.assign(buttonsMessage, m);
        }
        if (hasOptionalProperty(message, 'title') && message.title) {
            buttonsMessage.text = message.title;
            buttonsMessage.headerType = HeaderType.TEXT;
        }
        if (hasOptionalProperty(message, 'footer') && message.footer) {
            buttonsMessage.footerText = message.footer;
        }
        if (hasOptionalProperty(message, 'footerText') && message.footerText) {
            buttonsMessage.footerText = message.footerText;
        }
        if (hasOptionalProperty(message, 'contextInfo') && message.contextInfo) {
            buttonsMessage.contextInfo = message.contextInfo;
        }
        if (hasOptionalProperty(message, 'mentions') && message.mentions?.length) {
            buttonsMessage.contextInfo = {
                ...(buttonsMessage.contextInfo || {}),
                mentionedJid: message.mentions
            };
        }
        m = { buttonsMessage };
    }
    if (hasOptionalProperty(message, 'viewOnce') && !!message.viewOnce) {
        m = { viewOnceMessage: { message: m } };
    }
    if ((hasOptionalProperty(message, 'mentions') && message.mentions?.length) ||
        (hasOptionalProperty(message, 'mentionAll') && message.mentionAll) ||
        (hasOptionalProperty(message, 'groupMentions') && message.groupMentions?.length)) {
        m = cloneMessageContextPath(m);
        const target = normalizeMessageContent(m);
        const key = target?.[getContentType(target)];
        if (key && typeof key === 'object') {
            key.contextInfo = { ...key.contextInfo,
                ...(message.mentions?.length ? { mentionedJid: message.mentions } : {}),
                ...(message.groupMentions?.length ? { groupMentions: message.groupMentions.map(({ groupJid, groupSubject }) => ({ groupJid, groupSubject })) } : {}),
                ...(message.mentionAll ? { nonJidMentions: 1 } : {}) };
        }
    }
    const editedKey = hasNonNullishProperty(message, 'editCaption') ? message.editCaption.key : hasOptionalProperty(message, 'edit') ? message.edit : undefined;
    if (message.groupMentions?.length && !message.editCaption) {
        const { messageContextInfo, ...inner } = m;
        m = { groupMentionedMessage: { message: inner }, ...(messageContextInfo ? { messageContextInfo } : {}) };
    }
    if (editedKey || hasOptionalProperty(message, 'edit')) {
        m = {
            protocolMessage: {
                key: editedKey,
                editedMessage: m,
                timestampMs: Date.now(),
                type: WAProto.Message.ProtocolMessage.Type.MESSAGE_EDIT
            }
        };
    }
    if (hasOptionalProperty(message, 'contextInfo') && !!message.contextInfo) {
        m = cloneMessageContextPath(m);
        const target = normalizeMessageContent(m);
        const key = target?.[getContentType(target)];
        if (key && typeof key === 'object') {
            key.contextInfo = { ...key.contextInfo, ...message.contextInfo };
        }
    }
    if (hasOptionalProperty(message, 'albumParentKey') && !!message.albumParentKey) {
        m.messageContextInfo = {
            ...m.messageContextInfo,
            messageAssociation: {
                associationType: WAProto.MessageAssociation.AssociationType.MEDIA_ALBUM,
                parentMessageKey: message.albumParentKey
            }
        };
    }
    if (shouldIncludeReportingToken(m)) {
        m.messageContextInfo = m.messageContextInfo || {};
        if (!m.messageContextInfo.messageSecret) {
            m.messageContextInfo.messageSecret = randomBytes(32);
        }
    }
    return WAProto.Message.create(m);
};
const MESSAGE_ENVELOPES = [
    'ephemeralMessage', 'viewOnceMessage', 'documentWithCaptionMessage',
    'viewOnceMessageV2', 'viewOnceMessageV2Extension', 'editedMessage',
    'associatedChildMessage', 'pollCreationOptionImageMessage', 'groupStatusMessage', 'groupStatusMessageV2',
    'lottieStickerMessage', 'audioStickerMessage', 'groupMentionedMessage'
];
const envelopeKey = content => MESSAGE_ENVELOPES.find(key => content?.[key]?.message);
// Copia apenas o caminho até o conteúdo; preserva a mídia e o envelope original.
const cloneMessageContextPath = (content, depth = 0) => {
    if (!content || depth > 5) return content;
    const copy = { ...content };
    const wrapper = envelopeKey(content);
    if (wrapper && depth < 5) {
        copy[wrapper] = { ...content[wrapper], message: cloneMessageContextPath(content[wrapper].message, depth + 1) };
        return copy;
    }
    const key = getContentType(copy);
    if (key === 'conversation' && typeof copy.conversation === 'string') {
        copy.extendedTextMessage = { text: copy.conversation };
        delete copy.conversation;
    } else if (key && copy[key] && typeof copy[key] === 'object') {
        const inner = copy[key];
        copy[key] = { ...inner, ...(inner.contextInfo ? { contextInfo: { ...inner.contextInfo } } : {}) };
    }
    return copy;
};
export const generateWAMessageFromContent = (jid, message, options) => {
    // set timestamp to now
    // if not specified
    if (!options.timestamp) {
        options.timestamp = new Date();
    }
    if (!isJidNewsletter(jid) && (options.quoted || options.ephemeralExpiration)) {
        message = cloneMessageContextPath(message);
    }
    const innerMessage = normalizeMessageContent(message);
    const key = getContentType(innerMessage);
    const timestamp = unixTimestampSeconds(options.timestamp);
    const { quoted, userJid } = options;
    if (quoted && !isJidNewsletter(jid) && innerMessage?.[key] && typeof innerMessage[key] === 'object') {
        const participant = quoted.key.fromMe
            ? userJid // TODO: Add support for LIDs
            : quoted.participant || quoted.key.participant || quoted.key.remoteJid;
        let quotedMsg = normalizeMessageContent(quoted.message);
        const msgType = getContentType(quotedMsg);
        // strip any redundant properties
        const originalQuotedContent = quotedMsg?.[msgType];
        const quotedContent = originalQuotedContent && typeof originalQuotedContent === 'object'
            ? { ...originalQuotedContent } : originalQuotedContent;
        if (quotedContent && typeof quotedContent === 'object') delete quotedContent.contextInfo;
        quotedMsg = proto.Message.create(msgType ? { [msgType]: quotedContent } : {});
        const contextInfo = { ...innerMessage[key].contextInfo };
        contextInfo.participant = jidNormalizedUser(participant);
        contextInfo.stanzaId = quoted.key.id;
        contextInfo.quotedMessage = quotedMsg;
        // if a participant is quoted, then it must be a group
        // hence, remoteJid of group must also be entered
        if (jid !== quoted.key.remoteJid) {
            contextInfo.remoteJid = quoted.key.remoteJid;
        }
        if (contextInfo && innerMessage[key]) {
            /* @ts-ignore */
            innerMessage[key].contextInfo = contextInfo;
        }
    }
    if (
    // if we want to send a disappearing message
    !!options?.ephemeralExpiration &&
        // and it's not a protocol message -- delete, toggle disappear message
        key !== 'protocolMessage' &&
        // already not converted to disappearing message
        key !== 'ephemeralMessage' &&
        // newsletters don't support ephemeral messages
        !isJidNewsletter(jid) && innerMessage?.[key] && typeof innerMessage[key] === 'object') {
        /* @ts-ignore */
        innerMessage[key].contextInfo = {
            ...(innerMessage[key].contextInfo || {}),
            expiration: options.ephemeralExpiration || WA_DEFAULT_EPHEMERAL
            //ephemeralSettingTimestamp: options.ephemeralOptions.eph_setting_ts?.toString()
        };
    }
    const channelOriginal = isJidNewsletter(jid) ? message : undefined;
    message = WAProto.Message.create(message);
    const messageJSON = {
        key: {
            remoteJid: jid,
            fromMe: true,
            id: options?.messageId || generateMessageIDV2()
        },
        message: message,
        messageTimestamp: timestamp,
        messageStubParameters: [],
        participant: isJidGroup(jid) || isJidStatusBroadcast(jid) ? userJid : undefined, // TODO: Add support for LIDs
        status: WAMessageStatus.PENDING
    };
    const result = WAProto.WebMessageInfo.fromObject(messageJSON);
    if (channelOriginal) copyChannelUpload(channelOriginal, result.message);
    return result;
};
export const generateWAMessage = async (jid, content, options) => {
    // ensure msg ID is with every log
    options.logger = options?.logger?.child({ msgId: options.messageId });
    // Pass jid in the options to generateWAMessageContent
    return generateWAMessageFromContent(jid, await generateWAMessageContent(content, { ...options, jid }), options);
};
/** Get the key to access the true type of content */
export const getContentType = (content) => {
    if (content) {
        const keys = Object.keys(content);
        const key = keys.find(k => (k === 'conversation' || k.includes('Message')) && k !== 'senderKeyDistributionMessage');
        return key;
    }
};
/**
 * Normalizes ephemeral, view once messages to regular message content
 * Eg. image messages in ephemeral messages, in view once messages etc.
 * @param content
 * @returns
 */
export const normalizeMessageContent = (content) => {
    if (!content) {
        return undefined;
    }
    // set max iterations to prevent an infinite loop
    for (let i = 0; i < 5; i++) {
        const wrapper = envelopeKey(content);
        if (!wrapper) break;
        content = content[wrapper].message;
    }
    return content;
};
/**
 * Extract the true message content from a message
 * Eg. extracts the inner message from a disappearing message/view once message
 */
export const extractMessageContent = (content) => {
    const extractFromTemplateMessage = (msg) => {
        if (msg.imageMessage) {
            return { imageMessage: msg.imageMessage };
        }
        else if (msg.documentMessage) {
            return { documentMessage: msg.documentMessage };
        }
        else if (msg.videoMessage) {
            return { videoMessage: msg.videoMessage };
        }
        else if (msg.locationMessage) {
            return { locationMessage: msg.locationMessage };
        }
        else {
            return {
                conversation: 'contentText' in msg ? msg.contentText : 'hydratedContentText' in msg ? msg.hydratedContentText : ''
            };
        }
    };
    content = normalizeMessageContent(content);
    if (content?.buttonsMessage) {
        return extractFromTemplateMessage(content.buttonsMessage);
    }
    if (content?.templateMessage?.hydratedFourRowTemplate) {
        return extractFromTemplateMessage(content?.templateMessage?.hydratedFourRowTemplate);
    }
    if (content?.templateMessage?.hydratedTemplate) {
        return extractFromTemplateMessage(content?.templateMessage?.hydratedTemplate);
    }
    if (content?.templateMessage?.fourRowTemplate) {
        return extractFromTemplateMessage(content?.templateMessage?.fourRowTemplate);
    }
    return content;
};
/**
 * Returns the device predicted by message ID
 */
export const getDevice = (id) => /^3A.{18}$/.test(id)
    ? 'ios'
    : /^3E.{20}$/.test(id)
        ? 'web'
        : /^(.{21}|.{32})$/.test(id)
            ? 'android'
            : /^(3F|.{18}$)/.test(id)
                ? 'desktop'
                : 'unknown';
/** Upserts a receipt in the message */
export const updateMessageWithReceipt = (msg, receipt) => {
    msg.userReceipt = msg.userReceipt || [];
    const recp = msg.userReceipt.find(m => m.userJid === receipt.userJid);
    if (recp) {
        Object.assign(recp, receipt);
    }
    else {
        msg.userReceipt.push(receipt);
    }
};
/** Update the message with a new reaction */
export const updateMessageWithReaction = (msg, reaction) => {
    const authorID = getKeyAuthor(reaction.key);
    const reactions = (msg.reactions || []).filter(r => getKeyAuthor(r.key) !== authorID);
    reaction.text = reaction.text || '';
    reactions.push(reaction);
    msg.reactions = reactions;
};
/** Update the message with a new poll update */
export const updateMessageWithPollUpdate = (msg, update) => {
    const authorID = getKeyAuthor(update.pollUpdateMessageKey);
    const reactions = (msg.pollUpdates || []).filter(r => getKeyAuthor(r.pollUpdateMessageKey) !== authorID);
    if (update.vote?.selectedOptions?.length) {
        reactions.push(update);
    }
    msg.pollUpdates = reactions;
};
/** Update the message with a new event response */
export const updateMessageWithEventResponse = (msg, update) => {
    const authorID = getKeyAuthor(update.eventResponseMessageKey);
    const responses = (msg.eventResponses || []).filter(r => getKeyAuthor(r.eventResponseMessageKey) !== authorID);
    responses.push(update);
    msg.eventResponses = responses;
};
/**
 * Aggregates all poll updates in a poll.
 * @param msg the poll creation message
 * @param meId your jid
 * @returns A list of options & their voters
 */
export function getAggregateVotesInPollMessage({ message, pollUpdates }, meId) {
    const opts = message?.pollCreationMessage?.options ||
        message?.pollCreationMessageV2?.options ||
        message?.pollCreationMessageV3?.options ||
        message?.pollCreationMessageV5?.options ||
        message?.pollCreationMessageV6?.options ||
        [];
    const voteHashMap = opts.reduce((acc, opt) => {
        const hash = sha256(Buffer.from(opt.optionName || '')).toString();
        acc[hash] = {
            name: opt.optionName || '',
            voters: []
        };
        return acc;
    }, {});
    for (const update of pollUpdates || []) {
        const { vote } = update;
        if (!vote) {
            continue;
        }
        for (const option of vote.selectedOptions || []) {
            const hash = option.toString();
            let data = voteHashMap[hash];
            if (!data) {
                voteHashMap[hash] = {
                    name: 'Unknown',
                    voters: []
                };
                data = voteHashMap[hash];
            }
            voteHashMap[hash].voters.push(getKeyAuthor(update.pollUpdateMessageKey, meId));
        }
    }
    return Object.values(voteHashMap);
}
/**
 * Aggregates all event responses in an event message.
 * @param msg the event creation message
 * @param meId your jid
 * @returns A list of response types & their responders
 */
export function getAggregateResponsesInEventMessage({ eventResponses }, meId) {
    const responseTypes = ['GOING', 'NOT_GOING', 'MAYBE'];
    const responseMap = {};
    for (const type of responseTypes) {
        responseMap[type] = {
            response: type,
            responders: []
        };
    }
    for (const update of eventResponses || []) {
        const responseType = update.eventResponse || 'UNKNOWN';
        if (responseType !== 'UNKNOWN' && responseMap[responseType]) {
            responseMap[responseType].responders.push(getKeyAuthor(update.eventResponseMessageKey, meId));
        }
    }
    return Object.values(responseMap);
}
/** Given a list of message keys, aggregates them by chat & sender. Useful for sending read receipts in bulk */
export const aggregateMessageKeysNotFromMe = (keys) => {
    const keyMap = {};
    for (const { remoteJid, id, participant, fromMe } of keys) {
        if (!fromMe) {
            const uqKey = `${remoteJid}:${participant || ''}`;
            if (!keyMap[uqKey]) {
                keyMap[uqKey] = {
                    jid: remoteJid,
                    participant: participant,
                    messageIds: []
                };
            }
            keyMap[uqKey].messageIds.push(id);
        }
    }
    return Object.values(keyMap);
};
const REUPLOAD_REQUIRED_STATUS = [410, 404];
/**
 * Downloads the given message. Throws an error if it's not a media message
 */
export const downloadMediaMessage = async (message, type, options, ctx) => {
    const result = await downloadMsg().catch(async (error) => {
        if (ctx &&
            typeof error?.status === 'number' && // treat errors with status as HTTP failures requiring reupload
            REUPLOAD_REQUIRED_STATUS.includes(error.status)) {
            ctx.logger.info({ key: message.key }, 'sending reupload media request...');
            // request reupload
            message = await ctx.reuploadRequest(message);
            const result = await downloadMsg();
            return result;
        }
        throw error;
    });
    return result;
    async function downloadMsg() {
        const normalized = normalizeMessageContent(message.message);
        const header = normalized?.interactiveMessage?.header;
        const mContent = header?.imageMessage ? {imageMessage:header.imageMessage} :
            header?.videoMessage ? {videoMessage:header.videoMessage} :
            header?.documentMessage ? {documentMessage:header.documentMessage} :
            extractMessageContent(message.message);
        if (!mContent) {
            throw new Boom('No message present', { statusCode: 400, data: message });
        }
        const contentType = getContentType(mContent);
        let mediaType = contentType?.replace('Message', '');
        const media = mContent[contentType];
        if (!media || typeof media !== 'object' || (!media.url && !media.directPath && !media.thumbnailDirectPath)) {
            throw new Boom(`"${contentType}" message is not a media message`);
        }
        let download;
        if (contentType === 'stickerPackMessage') {
            download = media;
            mediaType = 'sticker-pack';
        }
        else if (media.thumbnailDirectPath && !media.url && !media.directPath) {
            download = {
                directPath: media.thumbnailDirectPath,
                mediaKey: media.mediaKey
            };
            mediaType = 'thumbnail-link';
        }
        else {
            download = media;
        }
        const stream = await downloadContentFromMessage(download, mediaType, options);
        if (type === 'buffer') {
            const bufferArray = [];
            for await (const chunk of stream) {
                bufferArray.push(chunk);
            }
            return Buffer.concat(bufferArray);
        }
        return stream;
    }
};
/** Checks whether the given message is a media message; if it is returns the inner content */
export const assertMediaContent = (content) => {
    content = extractMessageContent(content);
    const mediaContent = content?.documentMessage ||
        content?.imageMessage ||
        content?.videoMessage ||
        content?.audioMessage ||
        content?.stickerMessage;
    if (!mediaContent) {
        throw new Boom('given message is not a media message', { statusCode: 400, data: content });
    }
    return mediaContent;
};
//# sourceMappingURL=messages.js.map
