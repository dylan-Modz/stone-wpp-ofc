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
export interface StoneBloksNode { component: string; children?: StoneBloksNode[]; child?: StoneBloksNode; [key: string]: unknown }
export interface StoneBloksOptions { uuid?: string; fallback?: string; catalogId?: string; surfaceId?: string; version?: string; bodyText?: string; quoted?: unknown }
export interface StoneChannelQueryMethods {
 /** Experimental Bloks/A2UI surface; receiving-client compatibility is not guaranteed. */
 sendBloksWidget(jid: string, tree: StoneBloksNode, options?: StoneBloksOptions): Promise<unknown>;
 /** Pesquisa canais públicos pelo nome; suporta respostas JSON e Argo do documento desktop. */
 newsletterDirectorySearch(query: string, options?: StoneNewsletterSearchOptions): Promise<StoneNewsletterDirectoryPage>;
 newsletterSearch(query: string, options?: StoneNewsletterSearchOptions): Promise<StoneNewsletterDirectoryPage>;
 /** Metadados brutos devolvidos pelo servidor MEX; disponibilidade depende da conta. */
 newsletterFetchAllFollowing(): Promise<Record<string, unknown>[]>;
 newsletterMarkViewed(jid: string, serverIds: string[]): Promise<BinaryNode>;
}
export declare function createStoneChannelQueryMethods(socket: unknown): StoneChannelQueryMethods;
