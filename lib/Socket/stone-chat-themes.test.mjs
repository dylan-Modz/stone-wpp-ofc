import test from 'node:test';
import assert from 'node:assert/strict';
import {proto} from '../../Protocol/index.js';
import {buildChatThemeMessage,createChatThemeMethods} from './stone-chat-themes.js';
const decode=o=>proto.Message.decode(proto.Message.encode(o).finish());
test('native theme wire round trip preserves protocol type, timestamp, scheme, light/dark and doodle',()=>{
 const m=buildChatThemeMessage({colorScheme:'Pink',wallpaper:{type:'solid',light:'#FCE4EC',dark:'#4B2032',doodle:false}},1767000000000);
 const p=decode(m).protocolMessage;
 assert.equal(p.type,34);
 assert.equal(p.chatThemeSetting.settingTimestampMs.toString(),'1767000000000');
 assert.equal(p.chatThemeSetting.colorSchemeId,'Pink');
 assert.equal(p.chatThemeSetting.solidColor.backgroundLightArgb,0xfffce4ec);
 assert.equal(p.chatThemeSetting.solidColor.backgroundDarkArgb,0xff4b2032);
 assert.equal(p.chatThemeSetting.solidColor.isDoodleEnabled,false);
 assert.equal(decode(buildChatThemeMessage(false)).protocolMessage.chatThemeSetting.clearTheme,true);
 assert.throws(()=>buildChatThemeMessage({colorScheme:'invalid'}));
 assert.throws(()=>buildChatThemeMessage({wallpaper:{type:'solid',light:'#no',dark:'#FFFFFF'}}));
});
test('group administrator permitted, private supported, other JIDs and non-admin rejected; ack errors propagate',async()=>{
 const calls=[];let admin=true,fail=false;
 const socket=createChatThemeMethods({relayMessage:async(...args)=>{calls.push(args);if(fail)throw Error('ack error');return 'ID'},groupMetadata:async()=>({participants:[{id:'123@lid',admin:admin?'admin':null}]}),getIdentity:()=>({lid:'123:2@lid'})});
 const sent=await socket.setChatTheme('111@g.us',{colorScheme:'Royal-Blue',wallpaper:{type:'default',doodle:true}});
 assert.equal(sent.serverAcknowledged,true);assert.equal(calls[0][2].additionalAttributes.type,'media');
 assert.equal(calls[0][2].encMediaType,'chat_theme');assert.equal(calls[0][2].awaitServerAck,true);
 assert.equal((await socket.clearChatTheme('555@s.whatsapp.net')).id,'ID');
 admin=false;await assert.rejects(socket.clearChatTheme('111@g.us'),/administrador/);
 await assert.rejects(socket.clearChatTheme('123@newsletter'));assert.equal(calls.length,2);
 fail=true;await assert.rejects(socket.clearChatTheme('555@s.whatsapp.net'),/ack error/);
});
test('legacy protocol data and audio-sticker schema remain intact',()=>{
 const p=decode({protocolMessage:{type:32,key:{id:'ABC',remoteJid:'111@g.us',fromMe:true}}}).protocolMessage;
 assert.equal(p.type,32);assert.equal(p.key.id,'ABC');
 const s=decode({audioStickerMessage:{message:{stickerMessage:{mimetype:'image/webp'}}}});
 assert.equal(s.audioStickerMessage.message.stickerMessage.mimetype,'image/webp');
});
