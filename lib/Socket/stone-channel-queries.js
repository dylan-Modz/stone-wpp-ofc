import { executeWMexQuery } from './mex.js';
import { sendBloksWidget } from './stone-bloks.js';
import { searchStoneNewsletterDirectory } from './stone-channel-search.js';
function createStoneChannelQueries(socket,mex){
 return {
  sendBloksWidget(jid,tree,options){return sendBloksWidget(socket,jid,tree,options)},
  newsletterDirectorySearch(query, options){return searchStoneNewsletterDirectory(socket,query,options)},
  newsletterSearch(query, options){return searchStoneNewsletterDirectory(socket,query,options)},
  async newsletterFetchAllFollowing(){
   const list=await mex({},'6388546374527196','xwa2_newsletter_subscribed',socket.query,socket.generateMessageTag);
   if(!Array.isArray(list))throw Error('Stone: listagem de canais inesperada');
   return list;
  },
  async newsletterMarkViewed(jid,serverIds){
   if(typeof jid!=='string'||!/^[^@\s]+@newsletter$/.test(jid))throw TypeError('Informe um JID de canal válido');
   if(!Array.isArray(serverIds)||!serverIds.length||serverIds.length>100||serverIds.some(id=>typeof id!=='string'||!/^[1-9]\d{0,19}$/.test(id)))throw TypeError('Informe de 1 a 100 IDs de servidor válidos');
   const result=await socket.query({tag:'receipt',attrs:{to:jid,type:'view'},content:[{tag:'list',attrs:{},content:[...new Set(serverIds)].map(server_id=>({tag:'item',attrs:{server_id}}))}]});
   if(result?.tag!=='ack'||result.attrs?.error)throw Error('Stone: recibo de visualização não confirmado');
   return result;
  }
 };
}
export const createStoneChannelQueryMethods = socket => createStoneChannelQueries(socket, executeWMexQuery);
