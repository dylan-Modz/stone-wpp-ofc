import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveStoneAssociation, applyStoneAssociation } from './stone-associations.js';
import { channelWireMetadata } from './stone-newsletter-media.js';
const jid='123@s.whatsapp.net', key={remoteJid:jid,id:'parent',fromMe:true};
test('HD links image and preserves outer context',()=>{
 const a=resolveStoneAssociation(jid,{image:Buffer.from('media'),association:{type:'HD',parent:key}});
 const full={message:{imageMessage:{caption:'HD'},messageContextInfo:{messageSecret:Buffer.alloc(32)}}};
 applyStoneAssociation(jid,full,a);
 assert.equal(full.message.associatedChildMessage.message.imageMessage.caption,'HD');
 assert.equal(full.message.messageContextInfo.messageAssociation.associationType,10);
 assert.equal(full.message.messageContextInfo.messageAssociation.parentMessageKey.id,'parent');
 assert.equal(full.message.messageContextInfo.messageSecret.length,32);
});
test('invalid HD content, cross-chat parent and view once are rejected',()=>{
 for(const content of [{text:'x',association:{type:'HD',parent:key}},{image:Buffer.alloc(1),viewOnce:true,association:{type:'HD',parent:key}},{image:Buffer.alloc(1),association:{type:'HD',parent:{...key,remoteJid:'456@s.whatsapp.net'}}}]) assert.throws(()=>resolveStoneAssociation(jid,content));
});
test('poll metadata distinguishes text and image enum values',()=>{
 assert.equal(channelWireMetadata({pollCreationMessage:{pollContentType:1}},'',true).meta.contenttype,'text');
 assert.equal(channelWireMetadata({pollCreationMessage:{pollContentType:2}},'',false).meta.contenttype,'image');
 assert.equal(channelWireMetadata({reactionMessage:{}},'',true).meta.is_wamo_sub,undefined);
});
