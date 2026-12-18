export interface StoneUsernameMethods {
    getUsername(): Promise<{username: string | null; state: 'ACTIVE' | 'RESERVED' | null; key: string | null}>;
    setUsername(username: string): Promise<void>;
    removeUsername(): Promise<void>;
    checkUsernameAvailability(username: string): Promise<{available: boolean; suggestions: string[]}>;
    setUsernameKey(key: string): Promise<void>;
    removeUsernameKey(): Promise<void>;
    fetchUsernames(...jids: string[]): Promise<{id: string; username: string | null}[]>;
    resolveUsername(username: string, options?: {key?: string}): Promise<{lid: string; username: string} | {keyRequired: true} | null>;
}
export declare function createStoneUsernameMethods(socket: unknown, shouldIgnoreJid?: (jid: string) => boolean): StoneUsernameMethods;
