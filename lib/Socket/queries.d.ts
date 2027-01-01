import type { GroupMetadata } from '../Types/GroupMetadata.js';
export interface StoneGroupQueryMethods {
 communityFetchAllParticipants(jid: string): Promise<string[]>;
 getCommonGroups(jid: string): Promise<GroupMetadata[]>;
 /** Estimativa baseada nos metadados; servidor pode rejeitar operações. */
 groupPermissions(jid: string): Promise<{member:boolean;admin:boolean;canSendMessages:boolean;canEditSettings:boolean;canAddParticipants:boolean;canManageParticipants:boolean}>;
}
export declare function createStoneGroupQueryMethods(socket: unknown): StoneGroupQueryMethods;
