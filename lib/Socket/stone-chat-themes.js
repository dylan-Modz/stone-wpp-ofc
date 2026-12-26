// Native shared chat themes. Wire fields match the public protocol schema:
// CHAT_THEME_SETTING (34), ProtocolMessage.chatThemeSetting (30).
import { proto } from '../../Protocol/index.js';

export const CHAT_THEME_COLORS = Object.freeze(['Royal-Blue','Pearl-Indigo','Dark-Cerulean','Tyrian-Purple','Dune-Mono','Sunset-Orange','Charcoal-Green','Merino-Teal','Persian-Plum','Brown','Cream','Emerald','Lemon','Lime','Pink','Red','Sunrise-Orange','Warm-Yellow','Default','WhatsApp-Green']);
const colorSet = new Set(CHAT_THEME_COLORS);
const jidPattern = /^(?:\d+(?:-\d+)?@g\.us|\d+@(s\.whatsapp\.net|lid))$/;
const normalize = id => typeof id === 'string' ? id.replace(/:\d+@/,'@') : '';
const asArgb = value => {
    if (typeof value !== 'string' || !/^#[\da-f]{6}$/i.test(value)) throw new TypeError('Use uma cor #RRGGBB');
    return (0xff000000 + parseInt(value.slice(1),16)) >>> 0;
};
function colorScheme(value) {
    if (typeof value !== 'string') throw new TypeError('Tema inválido');
    const [name,...variants] = value.split('@');
    if (!colorSet.has(name) || variants.length > 2 || new Set(variants).size !== variants.length || variants.some(v => !['Tonal','Minimal'].includes(v))) throw new TypeError('Tema não reconhecido');
    return value;
}
export function buildChatThemeMessage(theme, timestamp = Date.now()) {
    if (!Number.isSafeInteger(timestamp) || timestamp <= 0) throw new TypeError('Horário inválido');
    const setting = {settingTimestampMs:timestamp};
    if (theme === false) setting.clearTheme = true;
    else {
        if (!theme || typeof theme !== 'object' || Array.isArray(theme) || (!theme.colorScheme && !theme.wallpaper)) throw new TypeError('Informe a cor do tema ou papel de parede nativo');
        if (theme.colorScheme !== undefined) setting.colorSchemeId = colorScheme(theme.colorScheme);
        if (theme.wallpaper !== undefined) {
            const w = theme.wallpaper;
            if (!w || typeof w !== 'object' || (w.doodle !== undefined && typeof w.doodle !== 'boolean')) throw new TypeError('Configuração de fundo inválida');
            if (w.type === 'default') setting.defaultWallpaper = w.doodle === undefined ? {} : {isDoodleEnabled:w.doodle};
            else if (w.type === 'solid') {
                setting.solidColor = {backgroundLightArgb:asArgb(w.light),backgroundDarkArgb:asArgb(w.dark),...(w.doodle===undefined?{}:{isDoodleEnabled:w.doodle})};
            } else throw new TypeError('Tipo de fundo não suportado');
        }
    }
    return {protocolMessage:{type:proto.Message.ProtocolMessage.Type.CHAT_THEME_SETTING,chatThemeSetting:setting}};
}
export function createChatThemeMethods({relayMessage,groupMetadata,getIdentity}) {
    const send = async (jid, theme) => {
        if (typeof jid !== 'string' || !jidPattern.test(jid)) throw new TypeError('Informe uma conversa privada ou grupo');
        const msg = buildChatThemeMessage(theme);
        if (jid.endsWith('@g.us')) {
            const meta = await groupMetadata(jid);
            const me = getIdentity() || {};
            const own = new Set([me.id, me.lid,me.phoneNumber].map(normalize).filter(Boolean));
            const admin = meta?.participants?.find(p=>[p.id,p.lid,p.phoneNumber,p.pn].map(normalize).some(id=>own.has(id)));
            if (!admin || !(admin.admin === 'admin' || admin.admin === 'superadmin' || admin.isAdmin || admin.isSuperAdmin)) throw new Error('O número conectado precisa ser administrador do grupo');
        }
        // A server ack confirms the message transport only, not rendering on a phone.
        const id = await relayMessage(jid,msg,{additionalAttributes:{type:'media'},encMediaType:'chat_theme',awaitServerAck:true});
        return {id,jid,serverAcknowledged:true};
    };
    return {setChatTheme:(jid,theme)=>send(jid,theme),clearChatTheme:jid=>send(jid,false)};
}
