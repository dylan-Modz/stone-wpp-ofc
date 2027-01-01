export * from './generics.js';
export * from './decode-wa-message.js';
export * from './messages.js';
export * from './messages-media.js';
export * from './validate-connection.js';
export * from './crypto.js';
export * from './signal.js';
export * from './noise-handler.js';
export * from './history.js';
export * from './chat-utils.js';
export * from './lt-hash.js';
export * from './auth-utils.js';
export * from './use-multi-file-auth-state.js';
export * from './link-preview.js';
export * from './event-buffer.js';
export * from './process-message.js';
export * from './message-retry-manager.js';
export * from './browser-utils.js';
export * from './companion-reg-client-utils.js';
export * from './identity-change-handler.js';
export * from './stanza-ack.js';
//# sourceMappingURL=index.d.ts.map
export * from "./use-sqlite-auth-state.js";
export * from "./sticker-pack.js";
export * from "./animated-sticker.js";
/** Gera o Pix copia e cola. `total` em centavos. */
export declare const makePixCode: (options: { name: string; key: string; total?: number; referenceId?: string }) => string;
export type ContentProblem = { field: string; problem: string };
/** Confere a enquete ou o evento nos limites do WhatsApp; lista vazia quando está tudo certo. */
export declare const validatePoll: (poll: import('../Types/index.js').PollMessageOptions) => ContentProblem[];
export declare const validateEvent: (event: import('../Types/index.js').EventMessageOptions) => ContentProblem[];
export type ReceivedStickerPack = { packId?: string; name: string; publisher: string; description?: string; cover?: Buffer; stickers: { data: Buffer; mimetype: string; emojis: string[]; accessibilityLabel?: string; isAnimated: boolean; isLottie: boolean }[] };
/** Abre um pacote de figurinhas recebido. */
export declare const readStickerPack: (archive: Buffer, message: import('../../Protocol/index.js').proto.Message.IStickerPackMessage) => Promise<ReceivedStickerPack>;
export type InteractiveResponse = { type: 'buttons' | 'template' | 'list' | 'native_flow'; id?: string; text?: string; title?: string; description?: string; name?: string; params?: unknown; answers?: Record<string, string | string[]>; flowResponse?: { flowId: string; flowName: string; title: string; answers: Record<string, unknown>; fields: unknown[] }; quotedId?: string; quotedParticipant?: string };
/** Lê a resposta de botão, lista, formulário ou fluxo, em um formato só. */
export declare const getInteractiveResponse: (message: import('../Types/index.js').WAMessage | import('../../Protocol/index.js').proto.IMessage | null | undefined) => InteractiveResponse | undefined;
