export interface StoneAccountQueryMethods {
 getContactQRLink(options?: {revoke?: boolean}): Promise<string>;
 revokeContactQRLink(): Promise<string>;
 resolveContactQRLink(input: string): Promise<{jid: string; name?: string; type?: string}>;
 resolveBusinessLink(input: string): Promise<{jid: string; name?: string; message?: string; verifiedName?: string; verifiedLevel?: string}>;
}
export declare function createStoneAccountMethods(socket: unknown): StoneAccountQueryMethods;
