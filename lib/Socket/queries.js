import { jidNormalizedUser } from '../WABinary/index.js';
function createStoneGroupQueries(socket,normalize){
 const requireGroup=jid=>{if(typeof jid!=='string'||!/^[^@\s]+@g\.us$/.test(jid))throw TypeError('Informe um JID de grupo válido');return jid};
 const idsOf=values=>new Set(values.filter(x=>typeof x==='string'&&x.includes('@')).map(normalize));
 const matches=(p,ids)=>[p.id,p.lid,p.phoneNumber].some(x=>typeof x==='string'&&x.includes('@')&&ids.has(normalize(x)));
 return {
  async communityFetchAllParticipants(jid){
   const res=await socket.query({tag:'iq',attrs:{to:requireGroup(jid),type:'get',xmlns:'w:g2'},content:[{tag:'linked_groups_participants',attrs:{}}]});
   const node=Array.isArray(res?.content)?res.content.find(x=>x.tag==='linked_groups_participants'):undefined;
   if(!node||node.content!=null&&!Array.isArray(node.content))throw Error('Stone: resposta de participantes inesperada');
   return [...new Set((node.content||[]).filter(x=>x.tag==='participant'&&typeof x.attrs?.jid==='string').map(x=>x.attrs.jid))];
  },
  async getCommonGroups(jid){
   if(typeof jid!=='string'||!/@(s\.whatsapp\.net|lid)$/.test(jid))throw TypeError('Informe um JID de usuário PN ou LID');
   const ids=idsOf([jid]),mapping=socket.signalRepository?.lidMapping;
   if(jid.endsWith('@lid')&&mapping?.getPNForLID){const pn=await mapping.getPNForLID(normalize(jid));if(pn)ids.add(normalize(pn))}
   if(jid.endsWith('@s.whatsapp.net')&&mapping?.getLIDForPN){const lid=await mapping.getLIDForPN(normalize(jid));if(lid)ids.add(normalize(lid))}
   const groups=await socket.groupFetchAllParticipating();
   return Object.values(groups).filter(g=>!g.isCommunity&&Array.isArray(g.participants)&&g.participants.some(p=>matches(p,ids)));
  },
  async groupPermissions(jid){
   const group=await socket.groupMetadata(requireGroup(jid)),me=socket.user||socket.authState?.creds?.me,ids=idsOf([me?.id,me?.lid]);
   if(!ids.size)throw Error('Stone: sessão ainda não autenticada');
   const p=group.participants.find(p=>matches(p,ids));
   if(!p)return {member:false,admin:false,canSendMessages:false,canEditSettings:false,canAddParticipants:false,canManageParticipants:false};
   const admin=p.admin==='admin'||p.admin==='superadmin'||p.isAdmin===true||p.isSuperAdmin===true;
   return {member:true,admin,canSendMessages:admin||group.announce===false,canEditSettings:admin||group.restrict===false,canAddParticipants:admin||group.memberAddMode===true,canManageParticipants:admin};
  }
 };
}
export const createStoneGroupQueryMethods = socket => createStoneGroupQueries(socket, jidNormalizedUser);
