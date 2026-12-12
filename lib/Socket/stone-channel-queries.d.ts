import type { BinaryNode } from '../WABinary/index.js';
export interface StoneChannelQueryMethods {
 /** Metadados brutos devolvidos pelo servidor MEX; disponibilidade depende da conta. */
 newsletterFetchAllFollowing(): Promise<Record<string, unknown>[]>;
 newsletterMarkViewed(jid: string, serverIds: string[]): Promise<BinaryNode>;
}
export declare function createStoneChannelQueryMethods(socket: unknown): StoneChannelQueryMethods;
