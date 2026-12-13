import type { BinaryNode } from '../WABinary/index.js';
export interface StoneNewsletterSearchOptions {
 limit?: number;
 categories?: string[];
 startCursor?: string;
}
export interface StoneNewsletterDirectoryPage {
 result: Record<string, unknown>[];
 page_info: { endCursor?: string | null; startCursor?: string | null; hasNextPage?: boolean } | null;
}
export interface StoneChannelQueryMethods {
 /** Pesquisa canais públicos pelo nome; suporta respostas JSON e Argo do documento desktop. */
 newsletterDirectorySearch(query: string, options?: StoneNewsletterSearchOptions): Promise<StoneNewsletterDirectoryPage>;
 newsletterSearch(query: string, options?: StoneNewsletterSearchOptions): Promise<StoneNewsletterDirectoryPage>;
 /** Metadados brutos devolvidos pelo servidor MEX; disponibilidade depende da conta. */
 newsletterFetchAllFollowing(): Promise<Record<string, unknown>[]>;
 newsletterMarkViewed(jid: string, serverIds: string[]): Promise<BinaryNode>;
}
export declare function createStoneChannelQueryMethods(socket: unknown): StoneChannelQueryMethods;
