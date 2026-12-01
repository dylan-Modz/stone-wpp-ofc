import type { proto } from '../../Protocol/index.js';
import type { BinaryNode } from '../WABinary/index.js';

export type NewsletterStatusContent = { text: string } | { preparedImage: proto.Message.IImageMessage };
export interface NewsletterStatusOptions {
    mediaId?: string;
    ackTimeoutMs?: number;
    serverIdTimeoutMs?: number;
    resolveServerId?: boolean;
}
export interface NewsletterStatusResult {
    key: { remoteJid: string; fromMe: true; id: string };
    newsletterStatusAck?: BinaryNode;
    newsletterStatusDelivered?: BinaryNode;
    newsletterStatusServerId?: string;
}
export type SendNewsletterStatus = (jid: string, content: NewsletterStatusContent, options?: NewsletterStatusOptions) => Promise<NewsletterStatusResult>;
export declare const sendTextNewsletterStatus: (sock: import('./newsletter.js').NewsletterSocket, ...args: Parameters<SendNewsletterStatus>) => ReturnType<SendNewsletterStatus>;
