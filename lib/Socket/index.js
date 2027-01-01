import { DEFAULT_CONNECTION_CONFIG } from '../Defaults/index.js';
import { makeCommunitiesSocket } from './communities.js';
import { createStoneAdditionalMethods } from './features.js';
import { createGroupProtectionMethods } from './group-protection.js';
import { createStoneAccountMethods } from './account.js';
import { createStoneGroupQueryMethods } from './queries.js';
import { createStoneChannelQueryMethods } from './channels.js';
import { createStoneSyncQueries } from './sync.js';
import { createStoneMessageActions } from './actions.js';
import { createStoneCalls } from '../VoIP/calls.js';
// export the last socket layer
const makeWASocket = (config) => {
    const newConfig = {
        ...DEFAULT_CONNECTION_CONFIG,
        ...config
    };
    const socket = makeCommunitiesSocket(newConfig);
    return Object.assign(socket, createStoneAdditionalMethods(socket), createGroupProtectionMethods(socket), createStoneAccountMethods(socket), createStoneGroupQueryMethods(socket), createStoneChannelQueryMethods(socket), createStoneSyncQueries(socket), createStoneMessageActions(socket), { calls: createStoneCalls(socket) });
};
export default makeWASocket;
