import { proto } from '../../Protocol/index.js';
import { generateMessageIDV2 } from '../Utils/generics.js';
import { QueryIds, XWAPaths } from '../Types/index.js';
import { generateProfilePicture } from '../Utils/messages-media.js';
import { getBinaryNodeChild } from '../WABinary/index.js';
import { makeGroupsSocket } from './groups.js';
import { executeWMexQuery as genericExecuteWMexQuery } from './mex.js';
const parseNewsletterCreateResponse = (response) => {
    const { id, thread_metadata: thread, viewer_metadata: viewer } = response;
    return {
        id: id,
        owner: undefined,
        name: thread.name.text,
        creation_time: parseInt(thread.creation_time, 10),
        description: thread.description.text,
        invite: thread.invite,
        subscribers: parseInt(thread.subscribers_count, 10),
        verification: thread.verification,
        picture: {
            id: thread.picture.id,
            directPath: thread.picture.direct_path
        },
        mute_state: viewer.mute
    };
};
const parseNewsletterMetadata = (result) => {
    if (typeof result !== 'object' || result === null) {
        return null;
    }
    if ('id' in result && typeof result.id === 'string') {
        return result;
    }
    if ('result' in result && typeof result.result === 'object' && result.result !== null && 'id' in result.result) {
        return result.result;
    }
    return null;
};
// Experimental text / pre-uploaded image channel status, based on the public protocol notes at
// https://github.com/rexxzyid/elaina-baileys/blob/main/EXPERIMENTAL.md
export const sendTextNewsletterStatus = async (sock, jid, content, options = {}) => {
    const text = typeof content?.text === 'string' ? content.text.trim() : '';
    const image = content?.preparedImage;
    const mediaId = String(options.mediaId || '');
    if (!/^\d+@newsletter$/.test(jid) || (image ? (!image.directPath || !image.fileSha256?.length || !mediaId || mediaId.length > 512) : (!text || text.length > 700))) {
        throw Object.assign(new Error('Invalid channel status text or JID'), { code: 'channel_status_invalid' });
    }
    const id = generateMessageIDV2(sock.user?.id);
    const attribution = proto.StatusAttribution?.Type?.NEWSLETTER_STATUS;
    const contextInfo = attribution === undefined ? {} : {
        statusAttributions: [{ type: attribution }],
        featureEligibilities: { canBeReshared: true }
    };
    const message = image ? { imageMessage: { ...image, contextInfo: { ...image.contextInfo, ...contextInfo } } } : { extendedTextMessage: { text, backgroundArgb: 0xff17679e, textArgb: 0xffffffff, font: 0, contextInfo } };
    const bytes = proto.Message.encode(message).finish();
    // Register before sending: the echo may arrive before the transport ACK.
    let echo, timer, resolveEcho;
    const echoed = new Promise(resolve => { resolveEcho = resolve; });
    const onStatus = node => {
        const a = node?.attrs || {};
        if (node?.tag !== 'status' || a.from !== jid || a.id !== id ||
            a.is_sender !== 'true' || !/^\d+$/.test(String(a.server_id || ''))) return;
        echo = node;
        resolveEcho(node);
    };
    sock.ws.on('CB:status', onStatus);
    try {
        const ack = await sock.query({
            tag: 'status',
            attrs: { to: jid, id, type: image ? 'media' : 'text', ...(image ? { media_id: mediaId } : {}) },
            content: [{ tag: 'plaintext', attrs: image ? { mediatype: 'image' } : {}, content: bytes }]
        }, Math.max(1000, Math.min(30000, Number(options.ackTimeoutMs) || 20000)));
        if (ack?.attrs?.error || ack?.attrs?.type === 'error') {
            throw Object.assign(new Error('Channel status rejected'), { code: ack.attrs.error || 'channel_status_rejected' });
        }
        const accepted = ack?.tag === 'ack' && ack?.attrs?.id === id && ack?.attrs?.class === 'status';
        if (options.resolveServerId !== false && !echo) {
            await Promise.race([echoed, new Promise(resolve => {
                timer = setTimeout(resolve, Math.max(1000, Math.min(20000, Number(options.serverIdTimeoutMs) || 8000)));
            })]);
        }
        return { key: { remoteJid: jid, fromMe: true, id },
            newsletterStatusAck: accepted ? ack : undefined,
            newsletterStatusDelivered: echo,
            newsletterStatusServerId: echo?.attrs?.server_id || (accepted && /^\d+$/.test(String(ack.attrs.server_id || '')) ? ack.attrs.server_id : undefined) };
    } finally {
        clearTimeout(timer);
        sock.ws.off('CB:status', onStatus);
    }
};
export const makeNewsletterSocket = (config) => {
    const sock = makeGroupsSocket(config);
    const { query, generateMessageTag } = sock;
    const executeWMexQuery = (variables, queryId, dataPath) => {
        return genericExecuteWMexQuery(variables, queryId, dataPath, query, generateMessageTag);
    };
    const newsletterUpdate = async (jid, updates) => {
        const variables = {
            newsletter_id: jid,
            updates: {
                ...updates,
                settings: null
            }
        };
        return executeWMexQuery(variables, QueryIds.UPDATE_METADATA, 'xwa2_newsletter_update');
    };
    return {
        ...sock,
        sendNewsletterStatus: (jid, content, options) => sendTextNewsletterStatus(sock, jid, content, options),
        newsletterCreate: async (name, description) => {
            const variables = {
                input: {
                    name,
                    description: description ?? null
                }
            };
            const rawResponse = await executeWMexQuery(variables, QueryIds.CREATE, XWAPaths.xwa2_newsletter_create);
            return parseNewsletterCreateResponse(rawResponse);
        },
        newsletterUpdate,
        newsletterSubscribers: async (jid) => {
            return executeWMexQuery({ newsletter_id: jid }, QueryIds.SUBSCRIBERS, XWAPaths.xwa2_newsletter_subscribers);
        },
        newsletterMetadata: async (type, key) => {
            const variables = {
                fetch_creation_time: true,
                fetch_full_image: true,
                fetch_viewer_metadata: true,
                input: {
                    key,
                    type: type.toUpperCase()
                }
            };
            const result = await executeWMexQuery(variables, QueryIds.METADATA, XWAPaths.xwa2_newsletter_metadata);
            return parseNewsletterMetadata(result);
        },
        newsletterFollow: (jid) => {
            return executeWMexQuery({ newsletter_id: jid }, QueryIds.FOLLOW, XWAPaths.xwa2_newsletter_join_v2);
        },
        newsletterUnfollow: (jid) => {
            return executeWMexQuery({ newsletter_id: jid }, QueryIds.UNFOLLOW, XWAPaths.xwa2_newsletter_leave_v2);
        },
        newsletterMute: (jid) => {
            return executeWMexQuery({ newsletter_id: jid }, QueryIds.MUTE, XWAPaths.xwa2_newsletter_mute_v2);
        },
        newsletterUnmute: (jid) => {
            return executeWMexQuery({ newsletter_id: jid }, QueryIds.UNMUTE, XWAPaths.xwa2_newsletter_unmute_v2);
        },
        newsletterUpdateName: async (jid, name) => {
            return await newsletterUpdate(jid, { name });
        },
        newsletterUpdateDescription: async (jid, description) => {
            return await newsletterUpdate(jid, { description });
        },
        newsletterUpdatePicture: async (jid, content) => {
            const { img } = await generateProfilePicture(content);
            return await newsletterUpdate(jid, { picture: img.toString('base64') });
        },
        newsletterRemovePicture: async (jid) => {
            return await newsletterUpdate(jid, { picture: '' });
        },
        newsletterReactMessage: async (jid, serverId, reaction) => {
            await query({
                tag: 'message',
                attrs: {
                    to: jid,
                    ...(reaction ? {} : { edit: '7' }),
                    type: 'reaction',
                    server_id: serverId,
                    id: generateMessageTag()
                },
                content: [
                    {
                        tag: 'reaction',
                        attrs: reaction ? { code: reaction } : {}
                    }
                ]
            });
        },
        newsletterFetchMessages: async (jid, count, since, after) => {
            const messageUpdateAttrs = {
                count: count.toString()
            };
            if (typeof since === 'number') {
                messageUpdateAttrs.since = since.toString();
            }
            if (after) {
                messageUpdateAttrs.after = after.toString();
            }
            const result = await query({
                tag: 'iq',
                attrs: {
                    id: generateMessageTag(),
                    type: 'get',
                    xmlns: 'newsletter',
                    to: jid
                },
                content: [
                    {
                        tag: 'message_updates',
                        attrs: messageUpdateAttrs
                    }
                ]
            });
            return result;
        },
        subscribeNewsletterUpdates: async (jid) => {
            const result = await query({
                tag: 'iq',
                attrs: {
                    id: generateMessageTag(),
                    type: 'set',
                    xmlns: 'newsletter',
                    to: jid
                },
                content: [{ tag: 'live_updates', attrs: {}, content: [] }]
            });
            const liveUpdatesNode = getBinaryNodeChild(result, 'live_updates');
            const duration = liveUpdatesNode?.attrs?.duration;
            return duration ? { duration: duration } : null;
        },
        newsletterAdminCount: async (jid) => {
            const response = await executeWMexQuery({ newsletter_id: jid }, QueryIds.ADMIN_COUNT, XWAPaths.xwa2_newsletter_admin_count);
            return response.admin_count;
        },
        newsletterChangeOwner: async (jid, newOwnerJid) => {
            await executeWMexQuery({ newsletter_id: jid, user_id: newOwnerJid }, QueryIds.CHANGE_OWNER, XWAPaths.xwa2_newsletter_change_owner);
        },
        newsletterDemote: async (jid, userJid) => {
            await executeWMexQuery({ newsletter_id: jid, user_id: userJid }, QueryIds.DEMOTE, XWAPaths.xwa2_newsletter_demote);
        },
        newsletterDelete: async (jid) => {
            await executeWMexQuery({ newsletter_id: jid }, QueryIds.DELETE, XWAPaths.xwa2_newsletter_delete_v2);
        }
    };
};
//# sourceMappingURL=newsletter.js.map