import { randomUUID } from 'node:crypto';
import { Boom } from '@hapi/boom';
import { executeWMexQuery } from './mex.js';
import { getBinaryNodeChild, getBinaryNodeChildren, assertNodeErrorFree, jidNormalizedUser, isLidUser, S_WHATSAPP_NET } from '../WABinary/index.js';
import { USyncQuery, USyncUser } from '../WAUSync/index.js';
const queryIds = { get: '25347099718279209', set: '25757341163897635', check: '26122779627399568', pin: '9749436995157074' };
const normalize = value => {
    if (typeof value !== 'string') throw new TypeError('Informe um username válido');
    return value.replace(/^@/, '');
};
const validate = value => {
    const s = normalize(value);
    if (!/^[a-zA-Z0-9_.]{3,35}$/.test(s) || !/[a-z]/i.test(s) || s.startsWith('.') || s.endsWith('.') || s.includes('..') || /^www\./i.test(s) || /\.(com|org|net|int|edu|gov|mil|arpa|html?|txt|xml)$/i.test(s) || /whatsapp|instagram|facebook|oculus/i.test(s)) throw new Boom('Username inválido', { statusCode: 400 });
    return s;
};
const validateKey = key => {
    if (typeof key !== 'string' || !/^(\d{4}|[A-Z0-9]{6})$/.test(key)) throw new Boom('A chave precisa ter quatro dígitos ou seis letras maiúsculas/dígitos', { statusCode: 400 });
    return key;
};
export function createStoneUsernameMethods(socket, shouldIgnoreJid = () => false) {
    const { query, generateMessageTag, authState, ev } = socket;
    const call = (action, path, variables) => executeWMexQuery(variables, queryIds[action], path, query, generateMessageTag);
    const sessionId = randomUUID();
    // Serialize own account reads and changes so old responses cannot overwrite new values.
    let queue = Promise.resolve();
    const exclusive = fn => {
        const task = queue.then(fn);
        queue = task.catch(() => {});
        return task;
    };
    const update = username => {
        if (authState.creds.me && authState.creds.me.username !== (username ?? undefined)) {
            ev.emit('creds.update', { me: { ...authState.creds.me, username: username ?? undefined } });
        }
    };
    const get = async () => {
        try {
            const response = await call('get','xwa2_username_get',{});
            const info = response?.username_info;
            const username = info?.username ? normalize(info.username) : null;
            update(username);
            return { username, state: ['ACTIVE','RESERVED'].includes(info?.state) ? info.state : null, key: info?.pin || null };
        } catch (error) {
            if (error?.output?.statusCode === 404) {
                update(null); return { username:null,state:null,key:null };
            }
            throw error;
        }
    };
    const successful = response => {
        if (response?.result !== 'SUCCESS') throw new Boom('O WhatsApp não confirmou a alteração do username', { statusCode: 400, data: response });
    };
    const known = new Map();
    const learnUsernames = entries => {
        const contacts=[];
        for(const {id,username} of entries) {
            if(typeof id!=='string' || (!isLidUser(id) && !id.endsWith('@s.whatsapp.net')) || username===undefined || username==='') continue;
            const jid=jidNormalizedUser(id);
            if(shouldIgnoreJid(jid)) continue;
            const value=username===null?null:normalize(username);
            if(known.has(jid) && known.get(jid)===value) continue;
            known.delete(jid); known.set(jid,value);
            if(known.size>5000) known.delete(known.keys().next().value);
            contacts.push({id:jid,username:value??undefined});
        }
        if(contacts.length) ev.emit('contacts.update',contacts);
    };
    return {
        learnUsernames,
        applySyncedOwnUsername: username => exclusive(() => update(username)),
        getUsername: () => exclusive(get),
        setUsername: username => exclusive(async () => {
            const value = validate(username);
            const { state } = await get();
            successful(await call('set','xwa2_username_set',{ input:value,reserved:state==='RESERVED',session_id:sessionId,source:'USER_INPUT' }));
            update(value);
        }),
        removeUsername: () => exclusive(async () => { successful(await call('set','xwa2_username_set',{})); update(null); }),
        async checkUsernameAvailability(username) {
            const value = validate(username);
            const response = await call('check','xwa2_username_check',{ input:value,session_id:sessionId,source:'USER_INPUT' });
            return { available: response?.result === 'SUCCESS', suggestions: Array.isArray(response?.suggestions) ? response.suggestions : [] };
        },
        setUsernameKey: key => exclusive(async () => { successful(await call('pin','xwa2_username_pin_set',{pin:validateKey(key)})); }),
        removeUsernameKey: () => exclusive(async () => { successful(await call('pin','xwa2_username_pin_set',{})); }),
        async fetchUsernames(...jids) {
            const usync = new USyncQuery().withUsernameProtocol();
            if (!jids.length) return [];
            for (const jid of jids) {
                if (typeof jid !== 'string' || !/@(?:s\.whatsapp\.net|lid)$/.test(jid)) throw new TypeError('Informe JIDs de usuários');
                usync.withUser(new USyncUser().withId(jid));
            }
            const response = await socket.executeUSyncQuery(usync);
            if (!response || !Array.isArray(response.list)) throw new Boom('Consulta de usernames indisponível', {statusCode:502});
            const entries = response.list.map(({id,username})=>({id,username:typeof username==='string' && username ? normalize(username) : null}));
            learnUsernames(entries);
            return entries;
        },
        async resolveUsername(username, { key } = {}) {
            const value = validate(username);
            if (key !== undefined) validateKey(key);
            const response = await query({
                tag:'iq',attrs:{to:S_WHATSAPP_NET,type:'get',xmlns:'usync'},
                content:[{tag:'usync',attrs:{context:'interactive',mode:'query',sid:generateMessageTag(),last:'true',index:'0'},content:[
                    {tag:'query',attrs:{},content:[{tag:'contact',attrs:{addressing_mode:'lid'}}]},
                    {tag:'list',attrs:{},content:[{tag:'user',attrs:{},content:[{tag:'contact',attrs:{username:value,...(key?{pin:key}:{})}}]}]}
                ]}]
            });
            const users = getBinaryNodeChildren(getBinaryNodeChild(getBinaryNodeChild(response,'usync'),'list'),'user');
            if (users.length !== 1) return null;
            const contact = getBinaryNodeChild(users[0],'contact');
            if (!contact) return null;
            assertNodeErrorFree(contact);
            if (contact.attrs.type === 'out') return null;
            if (!users[0].attrs.jid) return { keyRequired:true };
            const lid = jidNormalizedUser(users[0].attrs.jid);
            if (!isLidUser(lid)) throw new Boom('A consulta não retornou uma identidade LID', {statusCode:502});
            const resolved = contact.attrs.username ? normalize(contact.attrs.username) : value;
            ev.emit('contacts.upsert',[{id:lid,username:resolved}]);
            return { lid,username:resolved };
        }
    };
}
