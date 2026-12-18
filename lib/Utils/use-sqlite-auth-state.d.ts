import type { AuthenticationState } from '../Types/Auth.js';
export declare function useSqliteAuthState(filename: string): Promise<{ state: AuthenticationState; saveCreds: () => Promise<void>; close: () => Promise<void> }>;
