import { Boom } from '@hapi/boom';
import { proto } from '../../Protocol/index.js';
import { WAMessageAddressingMode, WAMessageStubType } from '../Types/index.js';
import { QueryIds, XWAPaths } from '../Types/Mex.js';
import { generateMessageIDV2, unixTimestampSeconds } from '../Utils/index.js';
import { getBinaryNodeChild, getBinaryNodeChildren, getBinaryNodeChildString, isLidUser, isPnUser, jidEncode, jidNormalizedUser, S_WHATSAPP_NET } from '../WABinary/index.js';
import { makeChatsSocket } from './chats.js';
import { executeWMexQuery } from './mex.js';
import { createGroupModerationMethods, groupModerationMetadata } from './stone-group-moderation.js';
export const invalid = message => new Boom(message, { statusCode: 400 });
export const unexpected = () => new Boom('Resposta inesperada do WhatsApp', { statusCode: 502 });
export const group = jid => { if (typeof jid !== 'string' || !/^[^@\s]+@g\.us$/.test(jid)) throw invalid('Informe um JID de grupo válido'); return jid; };
export const person = jid => { if (typeof jid !== 'string' || !/@(s\.whatsapp\.net|lid)$/.test(jid)) throw invalid('Informe um JID de usuário válido'); return jidNormalizedUser(jid); };
export const oneOf = (value, options, field) => { if (!options.includes(value)) throw invalid(`${field} deve ser ${options.join(' ou ')}`); return value; };
export const bool = (value, field) => { if (typeof value !== 'boolean') throw invalid(`${field} deve ser true ou false`); return value; };
const privateInvite = (invite, inviter) => {
    const { groupJid, inviteCode: code, inviteExpiration } = invite || {};
    if (!code || !Number(inviteExpiration)) throw invalid('Convite incompleto ou expirado');
    return { jid: group(groupJid), attrs: { code, expiration: inviteExpiration.toString(), admin: person(inviter) } };
};
export const updateGroupProperty = async (sock, jid, update) => {
    const result = await executeWMexQuery({ group_id: group(jid), update }, QueryIds.GROUP_UPDATE_PROPERTY, XWAPaths.xwa2_group_update_property, sock.query, sock.generateMessageTag);
    if (result?.state && result.state !== 'ACTIVE') throw new Boom(`O grupo está no estado ${result.state}`, { statusCode: 405, data: result });
};
export const createGroupMethods = (sock) => {
    const groupQuery = (jid, type, content) => sock.query({ tag: 'iq', attrs: { type, xmlns: 'w:g2', to: jid }, content });
    return {
        /** Lê os dados de vários grupos numa consulta só e diz quais falharam. */
        async groupMetadataBatch(jids) {
            if (!Array.isArray(jids) || jids.length > 10000) throw invalid('Informe uma lista de até 10000 grupos');
            const missing = new Set(jids.map(group)), groups = {}, errors = [], truncated = [];
            if (missing.size) {
                const result = await groupQuery('@g.us', 'get', [{ tag: 'query', attrs: {}, content: [...missing].map(jid => ({ tag: 'group', attrs: { jid } })) }]);
                for (const node of getBinaryNodeChildren(getBinaryNodeChild(result, 'groups'), 'group')) {
                    const { id, size, error } = node.attrs;
                    if (!id) continue;
                    const jid = id.includes('@') ? id : jidEncode(id, 'g.us');
                    if (!missing.delete(jid)) continue;
                    if (error) errors.push({ jid, status: error });
                    else if (node.attrs.truncated === 'true') truncated.push({ jid, size: Number(size) || 0 });
                    else groups[jid] = extractGroupMetadata({ tag: 'result', attrs: {}, content: [node] });
                }
            }
            return { groups, errors, truncated, missing: [...missing] };
        },
        /** Quem pode compartilhar o link de convite. */
        async groupMemberLinkMode(jid, mode) {
            oneOf(mode, ['admin_link', 'all_member_link'], 'mode');
            await updateGroupProperty(sock, jid, { member_link_mode: mode.toUpperCase() });
        },
        /** Quem pode enviar o histórico recente para membros novos. */
        async groupMemberShareHistoryMode(jid, mode) {
            oneOf(mode, ['admin_share', 'all_member_share'], 'mode');
            await updateGroupProperty(sock, jid, { member_share_group_history_mode: mode.toUpperCase() });
        },
        /** Bloqueia ou libera mensagens encaminhadas muitas vezes. */
        async groupRestrictForwarded(jid, enabled) {
            bool(enabled, 'enabled');
            await groupQuery(group(jid), 'set', [{ tag: enabled ? 'no_frequently_forwarded' : 'frequently_forwarded_ok', attrs: {} }]);
        },
        /** Retira pedidos de entrada que ainda esperam aprovação. */
        async groupCancelMembershipRequests(jid, participants) {
            if (!Array.isArray(participants) || !participants.length) throw invalid('Informe ao menos um participante');
            const result = await groupQuery(group(jid), 'set', [{ tag: 'cancel_membership_requests', attrs: {}, content: participants.map(p => ({ tag: 'participant', attrs: { jid: person(p) } })) }]);
            const affected = getBinaryNodeChildren(getBinaryNodeChild(result, 'cancel_membership_requests'), 'participant');
            if (!affected.length) throw unexpected();
            return affected.map(({ attrs }) => ({ jid: attrs.jid, status: attrs.error || '200' }));
        },
        /** Vê um convite privado sem aceitar. Convite expirado falha com 410. */
        async groupGetInviteInfoV4(invite, inviter) {
            const { jid, attrs } = privateInvite(invite, inviter);
            return extractGroupMetadata(await groupQuery(jid, 'get', [{ tag: 'query', attrs: {}, content: [{ tag: 'add_request', attrs }] }]));
        },
        /** Link da foto do grupo sem entrar nele: `{ jid, code }` ou `{ invite, inviter }`. */
        async groupInvitePicture(source, type = 'preview') {
            oneOf(type, ['preview', 'image'], 'type');
            const picture = { type, query: 'url' };
            let result;
            if (source?.invite) {
                const { jid, attrs } = privateInvite(source.invite, source.inviter);
                result = await sock.query({ tag: 'iq', attrs: { to: S_WHATSAPP_NET, target: jid, type: 'get', xmlns: 'w:profile:picture' }, content: [{ tag: 'picture', attrs: picture, content: [{ tag: 'add_request', attrs }] }] });
            } else {
                if (!source?.code) throw invalid('Informe o código do convite');
                result = await groupQuery(group(source.jid), 'get', [{ tag: 'picture', attrs: { ...picture, invite: source.code } }]);
            }
            return getBinaryNodeChild(result, 'picture')?.attrs.url;
        }
    };
};
export const makeGroupsSocket = (config) => {
    const sock = makeChatsSocket(config);
    const { authState, ev, query, upsertMessage } = sock;
    const groupQuery = async (jid, type, content) => query({
        tag: 'iq',
        attrs: {
            type,
            xmlns: 'w:g2',
            to: jid
        },
        content
    });
    const groupMetadata = async (jid) => {
        const result = await groupQuery(jid, 'get', [{ tag: 'query', attrs: { request: 'interactive' } }]);
        return extractGroupMetadata(result);
    };
    const groupFetchAllParticipating = async () => {
        const result = await query({
            tag: 'iq',
            attrs: {
                to: '@g.us',
                xmlns: 'w:g2',
                type: 'get'
            },
            content: [
                {
                    tag: 'participating',
                    attrs: {},
                    content: [
                        { tag: 'participants', attrs: {} },
                        { tag: 'description', attrs: {} }
                    ]
                }
            ]
        });
        const data = {};
        const groupsChild = getBinaryNodeChild(result, 'groups');
        if (groupsChild) {
            const groups = getBinaryNodeChildren(groupsChild, 'group');
            for (const groupNode of groups) {
                const meta = extractGroupMetadata({
                    tag: 'result',
                    attrs: {},
                    content: [groupNode]
                });
                data[meta.id] = meta;
            }
        }
        // TODO: properly parse LID / PN DATA
        sock.ev.emit('groups.update', Object.values(data));
        return data;
    };
    sock.ws.on('CB:ib,,dirty', async (node) => {
        const { attrs } = getBinaryNodeChild(node, 'dirty');
        if (attrs.type !== 'groups') {
            return;
        }
        await groupFetchAllParticipating();
        await sock.cleanDirtyBits('groups');
    });
    return {
        ...sock,
        ...createGroupModerationMethods(groupQuery),
        ...createGroupMethods(sock),
        groupMetadata,
        groupCreate: async (subject, participants) => {
            const key = generateMessageIDV2();
            const result = await groupQuery('@g.us', 'set', [
                {
                    tag: 'create',
                    attrs: {
                        subject,
                        key
                    },
                    content: participants.map(jid => ({
                        tag: 'participant',
                        attrs: { jid }
                    }))
                }
            ]);
            return extractGroupMetadata(result);
        },
        groupLeave: async (id) => {
            await groupQuery('@g.us', 'set', [
                {
                    tag: 'leave',
                    attrs: {},
                    content: [{ tag: 'group', attrs: { id } }]
                }
            ]);
        },
        groupUpdateSubject: async (jid, subject) => {
            await groupQuery(jid, 'set', [
                {
                    tag: 'subject',
                    attrs: {},
                    content: Buffer.from(subject, 'utf-8')
                }
            ]);
        },
        groupRequestParticipantsList: async (jid) => {
            const result = await groupQuery(jid, 'get', [
                {
                    tag: 'membership_approval_requests',
                    attrs: {}
                }
            ]);
            const node = getBinaryNodeChild(result, 'membership_approval_requests');
            const participants = getBinaryNodeChildren(node, 'membership_approval_request');
            return participants.map(v => v.attrs);
        },
        groupRequestParticipantsUpdate: async (jid, participants, action) => {
            const result = await groupQuery(jid, 'set', [
                {
                    tag: 'membership_requests_action',
                    attrs: {},
                    content: [
                        {
                            tag: action,
                            attrs: {},
                            content: participants.map(jid => ({
                                tag: 'participant',
                                attrs: { jid }
                            }))
                        }
                    ]
                }
            ]);
            const node = getBinaryNodeChild(result, 'membership_requests_action');
            const nodeAction = getBinaryNodeChild(node, action);
            const participantsAffected = getBinaryNodeChildren(nodeAction, 'participant');
            return participantsAffected.map(p => {
                return { status: p.attrs.error || '200', jid: p.attrs.jid };
            });
        },
        groupParticipantsUpdate: async (jid, participants, action) => {
            const result = await groupQuery(jid, 'set', [
                {
                    tag: action,
                    attrs: {},
                    content: participants.map(jid => ({
                        tag: 'participant',
                        attrs: { jid }
                    }))
                }
            ]);
            const node = getBinaryNodeChild(result, action);
            const participantsAffected = getBinaryNodeChildren(node, 'participant');
            return participantsAffected.map(p => {
                return { status: p.attrs.error || '200', jid: p.attrs.jid, content: p };
            });
        },
        groupUpdateDescription: async (jid, description) => {
            const metadata = await groupMetadata(jid);
            const prev = metadata.descId ?? null;
            await groupQuery(jid, 'set', [
                {
                    tag: 'description',
                    attrs: {
                        ...(description ? { id: generateMessageIDV2() } : { delete: 'true' }),
                        ...(prev ? { prev } : {})
                    },
                    content: description ? [{ tag: 'body', attrs: {}, content: Buffer.from(description, 'utf-8') }] : undefined
                }
            ]);
        },
        groupInviteCode: async (jid) => {
            const result = await groupQuery(jid, 'get', [{ tag: 'invite', attrs: {} }]);
            const inviteNode = getBinaryNodeChild(result, 'invite');
            return inviteNode?.attrs.code;
        },
        groupRevokeInvite: async (jid) => {
            const result = await groupQuery(jid, 'set', [{ tag: 'invite', attrs: {} }]);
            const inviteNode = getBinaryNodeChild(result, 'invite');
            return inviteNode?.attrs.code;
        },
        groupAcceptInvite: async (code) => {
            const results = await groupQuery('@g.us', 'set', [{ tag: 'invite', attrs: { code } }]);
            const result = getBinaryNodeChild(results, 'group');
            return result?.attrs.jid;
        },
        /**
         * revoke a v4 invite for someone
         * @param groupJid group jid
         * @param invitedJid jid of person you invited
         * @returns true if successful
         */
        groupRevokeInviteV4: async (groupJid, invitedJid) => {
            const result = await groupQuery(groupJid, 'set', [
                { tag: 'revoke', attrs: {}, content: [{ tag: 'participant', attrs: { jid: invitedJid } }] }
            ]);
            return !!result;
        },
        /**
         * accept a GroupInviteMessage
         * @param key the key of the invite message, or optionally only provide the jid of the person who sent the invite
         * @param inviteMessage the message to accept
         */
        groupAcceptInviteV4: ev.createBufferedFunction(async (key, inviteMessage) => {
            key = typeof key === 'string' ? { remoteJid: key } : key;
            const results = await groupQuery(inviteMessage.groupJid, 'set', [
                {
                    tag: 'accept',
                    attrs: {
                        code: inviteMessage.inviteCode,
                        expiration: inviteMessage.inviteExpiration.toString(),
                        admin: key.remoteJid
                    }
                }
            ]);
            // if we have the full message key
            // update the invite message to be expired
            if (key.id) {
                // create new invite message that is expired
                inviteMessage = proto.Message.GroupInviteMessage.fromObject(inviteMessage);
                inviteMessage.inviteExpiration = 0;
                inviteMessage.inviteCode = '';
                ev.emit('messages.update', [
                    {
                        key,
                        update: {
                            message: {
                                groupInviteMessage: inviteMessage
                            }
                        }
                    }
                ]);
            }
            // generate the group add message
            await upsertMessage({
                key: {
                    remoteJid: inviteMessage.groupJid,
                    id: generateMessageIDV2(sock.user?.id),
                    fromMe: false,
                    participant: key.remoteJid
                },
                messageStubType: WAMessageStubType.GROUP_PARTICIPANT_ADD,
                messageStubParameters: [JSON.stringify(authState.creds.me)],
                participant: key.remoteJid,
                messageTimestamp: unixTimestampSeconds()
            }, 'notify');
            return results.attrs.from;
        }),
        groupGetInviteInfo: async (code) => {
            const results = await groupQuery('@g.us', 'get', [{ tag: 'invite', attrs: { code } }]);
            return extractGroupMetadata(results);
        },
        groupToggleEphemeral: async (jid, ephemeralExpiration) => {
            const content = ephemeralExpiration
                ? { tag: 'ephemeral', attrs: { expiration: ephemeralExpiration.toString() } }
                : { tag: 'not_ephemeral', attrs: {} };
            await groupQuery(jid, 'set', [content]);
        },
        groupSettingUpdate: async (jid, setting) => {
            await groupQuery(jid, 'set', [{ tag: setting, attrs: {} }]);
        },
        groupMemberAddMode: async (jid, mode) => {
            await groupQuery(jid, 'set', [{ tag: 'member_add_mode', attrs: {}, content: mode }]);
        },
        groupJoinApprovalMode: async (jid, mode) => {
            await groupQuery(jid, 'set', [
                { tag: 'membership_approval_mode', attrs: {}, content: [{ tag: 'group_join', attrs: { state: mode } }] }
            ]);
        },
        groupFetchAllParticipating
    };
};
export const extractGroupMetadata = (result) => {
    const group = getBinaryNodeChild(result, 'group');
    if (!group) {
        // Mirror WAWeb: surface server/client errors with their code+text instead of crashing.
        const errorNode = getBinaryNodeChild(result, 'error');
        if (errorNode) {
            const code = errorNode.attrs.code ? +errorNode.attrs.code : 500;
            const text = errorNode.attrs.text || 'group metadata query failed';
            throw new Boom(text, { statusCode: code, data: errorNode });
        }
        throw new Boom('Invalid group metadata response: missing <group> node', { data: result });
    }
    if (!group.attrs.id) {
        throw new Boom('Invalid group metadata response: missing group id', { data: group });
    }
    const descChild = getBinaryNodeChild(group, 'description');
    let desc;
    let descId;
    let descOwner;
    let descOwnerPn;
    let descOwnerUsername;
    let descTime;
    if (descChild) {
        desc = getBinaryNodeChildString(descChild, 'body');
        descOwner = descChild.attrs.participant ? jidNormalizedUser(descChild.attrs.participant) : undefined;
        descOwnerPn = descChild.attrs.participant_pn ? jidNormalizedUser(descChild.attrs.participant_pn) : undefined;
        descOwnerUsername = descChild.attrs.participant_username || undefined;
        descTime = +descChild.attrs.t;
        descId = descChild.attrs.id;
    }
    const groupId = group.attrs.id.includes('@') ? group.attrs.id : jidEncode(group.attrs.id, 'g.us');
    const eph = getBinaryNodeChild(group, 'ephemeral')?.attrs.expiration;
    const memberAddMode = getBinaryNodeChildString(group, 'member_add_mode') === 'all_member_add';
    const metadata = {
        id: groupId,
        notify: group.attrs.notify,
        addressingMode: group.attrs.addressing_mode === 'lid' ? WAMessageAddressingMode.LID : WAMessageAddressingMode.PN,
        subject: group.attrs.subject,
        subjectOwner: group.attrs.s_o,
        subjectOwnerPn: group.attrs.s_o_pn,
        subjectOwnerUsername: group.attrs.s_o_username,
        subjectTime: +group.attrs.s_t,
        size: group.attrs.size ? +group.attrs.size : getBinaryNodeChildren(group, 'participant').length,
        creation: +group.attrs.creation,
        owner: group.attrs.creator ? jidNormalizedUser(group.attrs.creator) : undefined,
        ownerPn: group.attrs.creator_pn ? jidNormalizedUser(group.attrs.creator_pn) : undefined,
        ownerUsername: group.attrs.creator_username || undefined,
        owner_country_code: group.attrs.creator_country_code,
        desc,
        descId,
        descOwner,
        descOwnerPn,
        descOwnerUsername,
        descTime,
        linkedParent: getBinaryNodeChild(group, 'linked_parent')?.attrs.jid || undefined,
        restrict: !!getBinaryNodeChild(group, 'locked'),
        announce: !!getBinaryNodeChild(group, 'announcement'),
        ...groupModerationMetadata(group),
        isCommunity: !!getBinaryNodeChild(group, 'parent'),
        isCommunityAnnounce: !!getBinaryNodeChild(group, 'default_sub_group'),
        joinApprovalMode: !!getBinaryNodeChild(group, 'membership_approval_mode'),
        memberAddMode,
        participants: getBinaryNodeChildren(group, 'participant').map(({ attrs }) => {
            // TODO: Store LID MAPPINGS
            return {
                id: attrs.jid,
                phoneNumber: isLidUser(attrs.jid) && isPnUser(attrs.phone_number) ? attrs.phone_number : undefined,
                lid: isPnUser(attrs.jid) && isLidUser(attrs.lid) ? attrs.lid : undefined,
                username: attrs.participant_username || attrs.username || undefined,
                admin: (attrs.type || null)
            };
        }),
        ephemeralDuration: eph ? +eph : undefined
    };
    return metadata;
};
//# sourceMappingURL=groups.js.map
