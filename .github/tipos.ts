import { getFormAnswers, getStickerReaction, makePixCode, type AnyMessageContent, type WAMessage } from '../lib/index.js';
declare const msg: WAMessage;
export const a: AnyMessageContent[] = [
  { stickerReaction: { key: msg.key, sticker: Buffer.alloc(1) } },
  { poll: { name: 'q', values: ['a', 'b'], correctAnswer: 'a' } },
  { interactive: { text: 'x', form: { button: 'b', steps: [{ type: 'text', label: 'l', fields: [{ id: 'n', label: 'Nome' }] }] } } },
  { interactive: { text: 'x', buttons: [{ type: 'pix_key', name: 'n', key: 'k', keyType: 'EMAIL' }, { type: 'url', text: 't', url: 'u', webview: true }] } },
  { stickerPack: { name: 'n', publisher: 'p', cover: Buffer.alloc(1), stickers: [{ data: Buffer.alloc(1), audio: { url: './a.mp3' } }] } }
];
export const b: (string | number | undefined)[] = [makePixCode({ name: 'n', key: 'k' }), msg.key.device, getStickerReaction(msg.message)?.key.id ?? undefined, Object.keys(getFormAnswers(msg) ?? {})[0]];
