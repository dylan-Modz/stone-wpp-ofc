import type { Readable } from 'stream';
import type { URL } from 'url';
import { proto } from '../../Protocol/index.js';
import type { MediaType } from '../Defaults/index.js';
import type { BinaryNode } from '../WABinary/index.js';
import type { GroupMetadata } from './GroupMetadata.js';
import type { CacheStore } from './Socket.js';
export { proto as WAProto };
export type WAMessage = proto.IWebMessageInfo & {
    key: WAMessageKey;
    messageStubParameters?: any;
    category?: string;
    retryCount?: number;
};
export type WAMessageContent = proto.IMessage;
export type WAContactMessage = proto.Message.IContactMessage;
export type WAContactsArrayMessage = proto.Message.IContactsArrayMessage;
export type WAMessageKey = proto.IMessageKey & {
    remoteJidAlt?: string;
    remoteJidUsername?: string;
    participantAlt?: string;
    participantUsername?: string;
    server_id?: string;
    addressingMode?: string;
    isViewOnce?: boolean;
    /** Aparelho que enviou uma mensagem recebida: 0 é o celular, outro número é um aparelho conectado. */
    device?: number;
};
export type WATextMessage = proto.Message.IExtendedTextMessage;
export type WAContextInfo = proto.IContextInfo;
export type WALocationMessage = proto.Message.ILocationMessage;
export type WAGenericMediaMessage = proto.Message.IVideoMessage | proto.Message.IImageMessage | proto.Message.IAudioMessage | proto.Message.IDocumentMessage | proto.Message.IStickerMessage;
export declare const WAMessageStubType: typeof proto.WebMessageInfo.StubType;
export declare const WAMessageStatus: typeof proto.WebMessageInfo.Status;
import type { ILogger } from '../Utils/logger.js';
export type WAMediaPayloadURL = {
    url: URL | string;
};
export type WAMediaPayloadStream = {
    stream: Readable;
};
export type WAMediaUpload = Buffer | WAMediaPayloadStream | WAMediaPayloadURL;
/** Set of message types that are supported by the library */
export type MessageType = keyof proto.Message;
export declare enum WAMessageAddressingMode {
    PN = "pn",
    LID = "lid"
}
export type MessageWithContextInfo = 'imageMessage' | 'contactMessage' | 'locationMessage' | 'extendedTextMessage' | 'documentMessage' | 'audioMessage' | 'videoMessage' | 'call' | 'contactsArrayMessage' | 'liveLocationMessage' | 'templateMessage' | 'stickerMessage' | 'groupInviteMessage' | 'templateButtonReplyMessage' | 'productMessage' | 'listMessage' | 'orderMessage' | 'listResponseMessage' | 'buttonsMessage' | 'buttonsResponseMessage' | 'interactiveMessage' | 'interactiveResponseMessage' | 'pollCreationMessage' | 'requestPhoneNumberMessage' | 'messageHistoryBundle' | 'eventMessage' | 'newsletterAdminInviteMessage' | 'albumMessage' | 'stickerPackMessage' | 'pollResultSnapshotMessage' | 'messageHistoryNotice';
export type DownloadableMessage = {
    mediaKey?: Uint8Array | null;
    directPath?: string | null;
    url?: string | null;
};
export type MessageReceiptType = 'read' | 'read-self' | 'hist_sync' | 'peer_msg' | 'sender' | 'inactive' | 'played' | undefined;
export type MediaConnInfo = {
    auth: string;
    ttl: number;
    hosts: {
        hostname: string;
        maxContentLengthBytes: number;
    }[];
    fetchDate: Date;
};
export interface WAUrlInfo {
    'canonical-url': string;
    'matched-text': string;
    title: string;
    description?: string;
    jpegThumbnail?: Buffer;
    highQualityThumbnail?: proto.Message.IImageMessage;
    originalThumbnailUrl?: string;
}
type Mentionable = {
    /** Menciona grupos inteiros. */
    groupMentions?: { groupJid: string; groupSubject: string }[];
    /** list of jids that are mentioned in the accompanying text */
    mentions?: string[];
    /** mention all */
    mentionAll?: boolean;
};
type Contextable = {
    /** add contextInfo to the message */
    contextInfo?: proto.IContextInfo;
};
type ViewOnce = {
    viewOnce?: boolean;
};
type Editable = {
    edit?: WAMessageKey;
};
type WithDimensions = {
    width?: number;
    height?: number;
};
export type PollMessageOptions = {
    name: string;
    selectableCount?: number;
    values: string[];
    /** Transforma em quiz: a resposta certa, igual em `values`. O WhatsApp oferece quiz em canais. */
    correctAnswer?: string;
    /** Deixa as pessoas adicionarem opções à enquete. */
    allowAddOption?: boolean;
    /** Esconde o nome de quem votou. */
    hideParticipantName?: boolean;
    contentType?: 'TEXT' | 'IMAGE';
    optionImageHashes?: Uint8Array[];
    /** 32 byte message secret to encrypt poll selections */
    messageSecret?: Uint8Array;
    toAnnouncementGroup?: boolean;
};
export type EventMessageOptions = {
    name: string;
    description?: string;
    startDate: Date;
    endDate?: Date;
    location?: WALocationMessage;
    call?: 'audio' | 'video';
    isCancelled?: boolean;
    isScheduleCall?: boolean;
    extraGuestsAllowed?: boolean;
    messageSecret?: Uint8Array<ArrayBufferLike>;
};
export type AlbumMessageOptions = {
    /** Number of images expected in the album */
    expectedImageCount?: number;
    /** Number of videos expected in the album */
    expectedVideoCount?: number;
};
type SharePhoneNumber = {
    sharePhoneNumber: boolean;
};
type RequestPhoneNumber = {
    requestPhoneNumber: boolean;
};
export type AnyMediaMessageContent = (({
    image: WAMediaUpload;
    caption?: string;
    jpegThumbnail?: string;
} & Mentionable & Contextable & WithDimensions) | ({
    video: WAMediaUpload;
    caption?: string;
    gifPlayback?: boolean;
    jpegThumbnail?: string;
    /** if set to true, will send as a `video note` */
    ptv?: boolean;
} & Mentionable & Contextable & WithDimensions) | {
    audio: WAMediaUpload;
    /** if set to true, will send as a `voice note` */
    ptt?: boolean;
    /** Com `ptt: true`, converte qualquer áudio para mensagem de voz. Precisa do FFmpeg. */
    convertAudio?: boolean;
    /** optionally tell the duration of the audio */
    seconds?: number;
} | ({
    sticker: WAMediaUpload;
    isAnimated?: boolean;
} & WithDimensions) | ({
    /** Imagem da prévia do documento. */
    previewImage?: WAMediaUpload;
    document: WAMediaUpload;
    mimetype: string;
    fileName?: string;
    caption?: string;
} & Contextable)) & {
    mimetype?: string;
} & Editable & {
    /** key of the parent albumMessage to associate this media with */
    albumParentKey?: WAMessageKey;
    /** Associa uma cópia HD ou uma imagem de enquete à mensagem original. */
    association?: { type: keyof typeof proto.MessageAssociation.AssociationType | 'HD'; parent: WAMessageKey | WAMessage };
};
export type ButtonReplyInfo = {
    displayText: string;
    id: string;
    index: number;
};
export type InteractiveButtonItem = {
    name?: string;
    type?: string;
    buttonParamsJson?: string | Record<string, unknown>;
    /** Em botão de link: abre a página dentro do WhatsApp. */
    webview?: boolean;
    id?: string;
    buttonId?: string;
    texto?: string;
    text?: string;
    displayText?: string;
    buttonText?: {
        displayText?: string;
    };
    title?: string;
    url?: string;
    link?: string;
    copy_code?: string;
    copyCode?: string;
    code?: string;
    codigo?: string;
    phone_number?: string;
    phoneNumber?: string;
    numero?: string;
    sections?: unknown[];
};
export type InteractiveButtonOptions = {
    /** Carrossel experimental, de 2 a 10 cards com mídia. */
    cards?: import('../Socket/stone-message-actions.js').StoneCarouselCard[];
    text?: string;
    caption?: string;
    title?: string;
    subtitle?: string;
    footer?: string;
    footerText?: string;
    image?: WAMediaUpload;
    video?: WAMediaUpload;
    document?: WAMediaUpload;
    mimetype?: string;
    fileName?: string;
    gifPlayback?: boolean;
    jpegThumbnail?: string;
    width?: number;
    height?: number;
    buttons?: (InteractiveButtonItem | PaymentButton | BusinessButton)[];
    interactiveButtons?: (InteractiveButtonItem | PaymentButton | BusinessButton)[];
    messageParamsJson?: string;
    messageVersion?: number;
    /** Oferta nativa; a exibição do cartão depende do cliente. */
    limitedTimeOffer?: { text: string; copyCode?: string; url?: string; expirationTime?: number | Date };
    /** Formulário na conversa; não combina com outros botões. */
    form?: FormOptions;
    contextInfo?: proto.IContextInfo;
    mentions?: string[];
    mentionAll?: boolean;
};
export type FormOption = { id: string; title: string };
export type FormQuestion = { id: string; label: string; options: FormOption[]; multiple?: boolean; allowCustomAnswer?: boolean; default?: string | string[] };
export type FormStep = (FormQuestion & { type: 'choice'; button?: string }) | (Omit<FormQuestion, 'options'> & { type: 'pills'; button?: string; options: (FormOption & { followUps?: FormQuestion[] })[] }) | { type: 'text'; label: string; button?: string; fields: { id: string; label: string; required?: boolean; default?: string }[] };
/** Formulário na conversa, de 1 a 3 etapas. Leia a resposta com `getFormAnswers(msg)`. */
export type FormOptions = { button: string; steps: FormStep[] };
export type PixKeyType = 'CPF' | 'CNPJ' | 'PHONE' | 'EMAIL' | 'EVP';
export type PaymentMethod = { type: 'pix_key'; name: string; key: string; keyType: PixKeyType } | { type: 'pix_code'; code: string; name: string; key: string; keyType: PixKeyType } | { type: 'boleto'; digitableLine: string } | { type: 'payment_link'; url: string };
/** Valores sempre em centavos: 4990 é R$ 49,90. */
export type PaymentButton = { type: 'pix_key'; name: string; key: string; keyType: PixKeyType; note?: string; referenceId?: string }
    | { type: 'review_and_pay'; methods: PaymentMethod[]; currency: string; total?: number; goods?: 'physical-goods' | 'digital-goods'; note?: string; referenceId?: string; order?: { items: { id?: string; name: string; amount: number; quantity: number }[]; status?: string; subtotal?: number; tax?: number; shipping?: number; discount?: number } }
    | { type: 'payment_request'; text: string; method: PaymentMethod; total?: number; currency?: string }
    | { type: 'order_status'; referenceId: string; status: string; description?: string; payment?: { status: string; timestamp?: Date } }
    | { type: 'payment_reminder'; url: string; text: string; title: string; amountDue?: string; amountDueLabel?: string; dueDate?: string; dueDateLabel?: string; account?: string; overdue?: boolean };
/** Botões de catálogo e de fluxo de empresas. `businessPhoneNumber` é o número, só dígitos. */
export type BusinessButton = { type: 'cta_catalog'; businessPhoneNumber: string; productId?: string; text?: string } | { type: 'catalog_message'; businessPhoneNumber: string; thumbnailProductRetailerId?: string } | { type: 'galaxy_message'; text: string; flowId: string; flowToken?: string; flowMessageVersion?: string; flowAction?: 'navigate' | 'data_exchange'; flowActionPayload?: unknown; mode?: 'draft' | 'published'; flowName?: string };
export type InteractiveMessageContent = InteractiveButtonOptions & {
    interactive: true | InteractiveButtonOptions;
};
/** Direct format for classic buttons, including location thumbnail. */
export type ButtonsMessageInput = Omit<proto.Message.IButtonsMessage, 'buttons'> & {
    buttons?: Array<proto.Message.ButtonsMessage.IButton | {
        id?: string;
        text?: string;
        displayText?: string;
        buttonId?: string;
        buttonText?: { displayText?: string };
        type?: number;
    }>;
    image?: Buffer | Uint8Array;
    title?: string;
    subtitle?: string;
};
export type ButtonsMessageContent = {
    buttonsMessage: ButtonsMessageInput;
    mentions?: string[];
    mentionAll?: boolean;
    viewOnce?: boolean;
};
export type GroupInviteInfo = {
    inviteCode: string;
    inviteExpiration: number;
    text: string;
    jid: string;
    subject: string;
};
export type WASendableProduct = Omit<proto.Message.ProductMessage.IProductSnapshot, 'productImage'> & {
    productImage: WAMediaUpload;
};
export type StickerPackSticker = { data: WAMediaUpload; emojis?: string[]; accessibilityLabel?: string; /** Som da figurinha: até 10 s e 256 KB. MP3 e outros são convertidos com FFmpeg. */ audio?: WAMediaUpload };
export type StickerPackOptions = { name: string; publisher: string; cover: WAMediaUpload; stickers: StickerPackSticker[]; description?: string; packId?: string };
export type ReplyButtonsOptions = { text: string; footer?: string; header?: Pick<InteractiveButtonOptions,'title'|'image'|'video'|'document'|'mimetype'|'fileName'>; buttons: ({id:string;text:string}|proto.Message.ButtonsMessage.IButton)[] };
export type AnyRegularMessageContent = ({ replyButtons: ReplyButtonsOptions } & Mentionable & Contextable) | { stickerPack: StickerPackOptions } | ButtonsMessageContent | InteractiveMessageContent | (({
    text: string;
    linkPreview?: WAUrlInfo | null;
} & Mentionable & Contextable & Editable) | AnyMediaMessageContent | {
    event: EventMessageOptions;
} | ({
    poll: PollMessageOptions;
} & Mentionable & Contextable & Editable) | ({
    album: AlbumMessageOptions;
} & Contextable & Mentionable) | {
    contacts: {
        displayName?: string;
        contacts: proto.Message.IContactMessage[];
    };
} | {
    location: WALocationMessage;
} | {
    react: proto.Message.IReactionMessage;
} | {
    /** Troca só a legenda de uma mídia enviada por você. */
    editCaption: { key: WAMessageKey; mediaType: 'image' | 'video' | 'document'; caption: string };
} | {
    /** Reage com uma figurinha (WebP). Apague a mensagem enviada para remover. */
    stickerReaction: { key: WAMessageKey; sticker: WAMediaUpload; isAnimated?: boolean; width?: number; height?: number };
} | {
    buttonReply: ButtonReplyInfo;
    type: 'template' | 'plain';
} | {
    groupInvite: GroupInviteInfo;
} | {
    listReply: Omit<proto.Message.IListResponseMessage, 'contextInfo'>;
} | {
    pin: WAMessageKey;
    type: proto.PinInChat.Type;
    /**
     * 24 hours, 7 days, 30 days
     */
    time?: 86400 | 604800 | 2592000;
} | {
    product: WASendableProduct;
    businessOwnerJid?: string;
    body?: string;
    footer?: string;
} | SharePhoneNumber | RequestPhoneNumber) & ViewOnce;
export type AnyMessageContent = AnyRegularMessageContent | {
    forward: WAMessage;
    force?: boolean;
} | {
    /** Delete your message or anyone's message in a group (admin required) */
    delete: WAMessageKey;
} | {
    disappearingMessagesInChat: boolean | number;
} | {
    limitSharing: boolean;
};
export type GroupMetadataParticipants = Pick<GroupMetadata, 'participants'>;
type MinimalRelayOptions = {
    /** override the message ID with a custom provided string */
    messageId?: string;
    /** should we use group metadata cache, or fetch afresh from the server; default assumed to be "true" */
    useCachedGroupMetadata?: boolean;
    /** Publicação exclusiva para assinantes de canal, quando disponível. */
    newsletterSubscriberOnly?: boolean;
    /** Aguarda ACK para uma publicação em canal. */
    newsletterWaitForAck?: boolean;
};
export type MessageRelayOptions = MinimalRelayOptions & {
    /** only send to a specific participant; used when a message decryption fails for a single user */
    participant?: {
        jid: string;
        count: number;
    };
    /** additional attributes to add to the WA binary node */
    additionalAttributes?: {
        [_: string]: string;
    };
    additionalNodes?: BinaryNode[];
    /** should we use the devices cache, or fetch afresh from the server; default assumed to be "true" */
    useUserDevicesCache?: boolean;
    /** jid list of participants for status@broadcast */
    statusJidList?: string[];
};
export type MiscMessageGenerationOptions = MinimalRelayOptions & {
    /** Agendamento nativo: Date ou Unix seconds, somente texto, imagem ou vídeo. */
    scheduledTimestamp?: Date | number;
    /** Nós e atributos extras só desta mensagem. */
    additionalNodes?: import('../WABinary/index.js').BinaryNode[];
    additionalAttributes?: Record<string, string>;
    /** optional, if you want to manually set the timestamp of the message */
    timestamp?: Date;
    /** the message you want to quote */
    quoted?: WAMessage;
    /** disappearing messages settings */
    ephemeralExpiration?: number | string;
    /** timeout for media upload to WA server */
    mediaUploadTimeoutMs?: number;
    /** jid list of participants for status@broadcast */
    statusJidList?: string[];
    /** backgroundcolor for status */
    backgroundColor?: string;
    /** font type for status */
    font?: number;
    /** if it is broadcast */
    broadcast?: boolean;
};
export type MessageGenerationOptionsFromContent = MiscMessageGenerationOptions & {
    userJid: string;
};
export type WAMediaUploadFunction = (encFilePath: string, opts: {
    fileEncSha256B64: string;
    mediaType: MediaType | 'gif' | 'ptt' | 'ptv';
    timeoutMs?: number;
    newsletter?: boolean;
}) => Promise<{
    mediaUrl: string;
    directPath: string;
    meta_hmac?: string;
    ts?: number;
    fbid?: number;
    handle?: string;
}>;
export type MediaGenerationOptions = {
    logger?: ILogger;
    mediaTypeOverride?: MediaType;
    upload: WAMediaUploadFunction;
    /** cache media so it does not have to be uploaded again */
    mediaCache?: CacheStore;
    mediaUploadTimeoutMs?: number;
    options?: RequestInit;
    backgroundColor?: string;
    font?: number;
};
export type MessageContentGenerationOptions = MediaGenerationOptions & {
    getUrlInfo?: (text: string) => Promise<WAUrlInfo | undefined>;
    getProfilePicUrl?: (jid: string, type: 'image' | 'preview') => Promise<string | undefined>;
    getCallLink?: (type: 'audio' | 'video', event?: {
        startTime: number;
    }) => Promise<string | undefined>;
    jid?: string;
};
export type MessageGenerationOptions = MessageContentGenerationOptions & MessageGenerationOptionsFromContent;
/**
 * Type of message upsert
 * 1. notify => notify the user, this message was just received
 * 2. append => append the message to the chat history, no notification required
 */
export type MessageUpsertType = 'append' | 'notify';
export type MessageUserReceipt = proto.IUserReceipt;
export type WAMessageUpdate = {
    update: Partial<WAMessage>;
    key: WAMessageKey;
};
export type WAMessageCursor = {
    before: WAMessageKey | undefined;
} | {
    after: WAMessageKey | undefined;
};
export type MessageUserReceiptUpdate = {
    key: WAMessageKey;
    receipt: MessageUserReceipt;
};
export type MediaDecryptionKeyInfo = {
    iv: Uint8Array;
    cipherKey: Uint8Array;
    macKey?: Uint8Array;
};
export type MinimalMessage = Pick<WAMessage, 'key' | 'messageTimestamp'>;
//# sourceMappingURL=Message.d.ts.map
