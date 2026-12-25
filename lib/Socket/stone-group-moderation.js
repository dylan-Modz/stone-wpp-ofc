const children = (node, tag) => Array.isArray(node?.content)
    ? node.content.filter(child => child.tag === tag) : [];
const child = (node, tag) => children(node, tag)[0];
const validGroup = jid => {
    if (typeof jid !== 'string' || !/^[^@\s]+@g\.us$/.test(jid)) throw new TypeError('Informe um JID de grupo válido');
    return jid;
};
export function groupModerationMetadata(group) {
    return { suspended: !!child(group, 'suspended'), allowAdminReports: !!child(group, 'allow_admin_reports') };
}
export function groupModerationUpdate(tag) {
    if (tag === 'suspended' || tag === 'unsuspended') return { suspended: tag === 'suspended' };
    if (tag === 'allow_admin_reports' || tag === 'not_allow_admin_reports') return { allowAdminReports: tag === 'allow_admin_reports' };
}
export function parseGroupAdminReports(result) {
    return children(child(result, 'reports'), 'report')
        .filter(node => typeof node.attrs?.message_id === 'string' && node.attrs.message_id)
        .map(node => ({
            messageId: node.attrs.message_id,
            reporters: children(node, 'reporter')
                .filter(reporter => typeof reporter.attrs?.jid === 'string' && reporter.attrs.jid)
                .map(reporter => ({ jid: reporter.attrs.jid, timestamp: Number(reporter.attrs.timestamp) || 0 }))
        }));
}
export function createGroupModerationMethods(query) {
    return {
        async groupAllowAdminReports(jid, allow) {
            if (typeof allow !== 'boolean') throw new TypeError('Informe true ou false para denúncias');
            await query(validGroup(jid), 'set', [{ tag: allow ? 'allow_admin_reports' : 'not_allow_admin_reports', attrs: {} }]);
        },
        async groupFetchAdminReports(jid) {
            return parseGroupAdminReports(await query(validGroup(jid), 'get', [{ tag: 'reports', attrs: {} }]));
        },
        async groupReportMessageToAdmins(jid, messageId) {
            if (typeof messageId !== 'string' || !messageId.trim()) throw new TypeError('Informe o ID original da mensagem');
            await query(validGroup(jid), 'set', [{
                tag: 'reports', attrs: {},
                content: [{ tag: 'report', attrs: { message_id: messageId } }]
            }]);
        }
    };
}
