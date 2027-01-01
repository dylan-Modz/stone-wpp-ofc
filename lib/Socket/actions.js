import { randomBytes } from 'node:crypto';
import { proto } from '../../Protocol/index.js';
import { normalizeMessageContent } from '../Utils/messages.js';
import { aesEncryptGCM, hmacSign, sha256 } from '../Utils/crypto.js';
import { jidNormalizedUser } from '../WABinary/index.js';
function createStoneMessageMethods(socket, deps){
 const {normalizeMessageContent,jidNormalizedUser,proto,aesEncryptGCM,hmacSign,sha256,randomBytes}=deps;
 const responses={going:1,not_going:2,maybe:3};
 const context=async original=>{
  const key=original?.key,content=normalizeMessageContent(original?.message);
  if(!key?.id||typeof key.remoteJid!=='string'||!content)throw TypeError('Informe a mensagem original completa');
  const jid=key.remoteJid;
  if(!/@(g\.us|s\.whatsapp\.net|lid)$/.test(jid))throw TypeError('Conversa não suportada por este método');
  const secret=content.messageContextInfo?.messageSecret||original.message?.messageContextInfo?.messageSecret;
  if(!(secret instanceof Uint8Array)||secret.length!==32)throw Error('Mensagem original sem segredo de criptografia');
  const me=socket.authState?.creds?.me||socket.user;
  if(!me?.id)throw Error('Sessão não autenticada');
  const group=jid.endsWith('@g.us');
  const mode=group?(await socket.groupMetadata(jid)).addressingMode:(jid.endsWith('@lid')?'lid':'pn');
  const own=mode==='lid'?me.lid:me.id;
  if(!own)throw Error('Identidade PN/LID indisponível para a conversa');
  const sender=jidNormalizedUser(own);
  const creator=jidNormalizedUser(key.fromMe?sender:group?key.participant||original.participant:jid);
  if(!creator||!/@(lid|s\.whatsapp\.net)$/.test(creator))throw Error('Autor original não identificado');
  return {key,content,jid,secret,sender,creator};
 };
 const encrypt=(ctx,label,plain)=>{
  const info=Buffer.concat([Buffer.from(ctx.key.id),Buffer.from(ctx.creator),Buffer.from(ctx.sender),Buffer.from(label),Buffer.from([1])]);
  const derived=hmacSign(info,hmacSign(ctx.secret,Buffer.alloc(32)));
  const encIv=randomBytes(12);
  const aad=label==='Enc Comment'?Buffer.alloc(0):Buffer.from(`${ctx.key.id}\0${ctx.sender}`);
  return {encIv,encPayload:aesEncryptGCM(plain,derived,encIv,aad)};
 };
 return {
  async sendPollVote(original,selected){
   if(!Array.isArray(selected)||selected.some(x=>typeof x!=='string'))throw TypeError('Informe uma lista de opções da enquete');
   const ctx=await context(original);
   const poll=ctx.content.pollCreationMessage||ctx.content.pollCreationMessageV2||ctx.content.pollCreationMessageV3||ctx.content.pollCreationMessageV5||ctx.content.pollCreationMessageV6;
   if(!poll||!Array.isArray(poll.options))throw TypeError('Mensagem original não é uma enquete');
   if(poll.options.some(x=>x.optionHash))throw Error('Votos em enquetes com imagens ainda não suportados');
   const names=[...new Set(selected)],available=new Set(poll.options.map(x=>x.optionName));
   if(names.some(x=>!available.has(x)))throw RangeError('Opção inexistente na enquete');
   if(poll.selectableOptionsCount>0&&names.length>poll.selectableOptionsCount)throw RangeError('Quantidade de votos excede o limite');
   const encoded=proto.Message.PollVoteMessage.encode({selectedOptions:names.map(x=>sha256(Buffer.from(x)))}).finish();
   const vote=encrypt(ctx,'Poll Vote',encoded);
   return socket.relayMessage(ctx.jid,{pollUpdateMessage:{pollCreationMessageKey:ctx.key,vote,senderTimestampMs:Date.now()}},{additionalNodes:[{tag:'meta',attrs:{polltype:'vote'}}]});
  },
  async sendEventResponse(original,response){
   if(!Object.hasOwn(responses,response))throw TypeError('Resposta deve ser going, not_going ou maybe');
   const ctx=await context(original);
   if(!ctx.content.eventMessage||ctx.content.eventMessage.isCanceled)throw Error('Evento inexistente ou cancelado');
   const encoded=proto.Message.EventResponseMessage.encode({response:responses[response],timestampMs:Date.now()}).finish();
   return socket.relayMessage(ctx.jid,{encEventResponseMessage:{eventCreationMessageKey:ctx.key,...encrypt(ctx,'Event Response',encoded)}},{});
  },
  async sendCarouselMessage(jid,data,options={}){
   if(typeof jid!=='string'||!/@(g\.us|s\.whatsapp\.net|lid)$/.test(jid))throw TypeError('Informe uma conversa válida');
   if(!data||!Array.isArray(data.cards)||data.cards.length<2||data.cards.length>10)throw RangeError('Informe de 2 a 10 cards');
   if(data.cards.some(c=>!c||typeof c!=='object'||!Array.isArray(c.buttons)||!c.buttons.length||c.buttons.length>3||(!c.image&&!c.video)))throw TypeError('Cada card precisa de imagem ou vídeo e de 1 a 3 botões');
   return socket.sendMessage(jid,{interactive:{text:data.text||'',footer:data.footer,cards:data.cards}},options);
  }
 };
}
export const createStoneMessageActions=socket=>createStoneMessageMethods(socket,{normalizeMessageContent,jidNormalizedUser,proto,aesEncryptGCM,hmacSign,sha256,randomBytes});
