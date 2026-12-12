export function createStoneAccountMethods(socket){
 const child=(node,tag)=>Array.isArray(node?.content)?node.content.find(x=>x?.tag===tag):undefined;
 const codeOf=(input,kind)=>{
  if(typeof input!=='string')throw TypeError('Informe um código ou link válido');
  const value=input.trim(), link=/^https:\/\/(?:wa\.me|api\.whatsapp\.com)\/(qr|message)\/([A-Za-z0-9_-]{1,128})\/?(?:[?#].*)?$/i.exec(value);
  if(link&&link[1]===kind)return link[2];
  if(/^[A-Za-z0-9_-]{1,128}$/.test(value))return value;
  throw TypeError('Link ou código WhatsApp inválido');
 };
 const qr=async(type,attrs)=>{
  const result=await socket.query({tag:'iq',attrs:{type,xmlns:'w:qr',to:'s.whatsapp.net'},content:[{tag:'qr',attrs}]});
  const node=child(result,'qr');if(!node)throw Error('Stone: resposta sem QR');return node;
 };
 const getContactQRLink=async({revoke=false}={})=>{
  if(typeof revoke!=='boolean')throw TypeError('revoke deve ser booleano');
  const result=await qr('set',{type:'contact',action:revoke?'revoke':'get'});
  return `https://wa.me/qr/${codeOf(result.attrs?.code,'qr')}`;
 };
 const resolve=async(input,kind)=>{
  const result=await qr('get',{code:codeOf(input,kind)});
  const jid=result.attrs?.jid;
  if(typeof jid!=='string'||!jid.includes('@'))throw Error('Stone: resposta sem JID');
  return {result,jid};
 };
 return {
  getContactQRLink,
  revokeContactQRLink:()=>getContactQRLink({revoke:true}),
  async resolveContactQRLink(input){const {result,jid}=await resolve(input,'qr');return {jid,name:result.attrs.notify,type:result.attrs.type}},
  async resolveBusinessLink(input){
   const {result,jid}=await resolve(input,'message');
   const business=child(result,'business')?.attrs,message=child(result,'message')?.content;
   return {jid,name:result.attrs.notify,message:typeof message==='string'?message:message instanceof Uint8Array?Buffer.from(message).toString('utf8'):undefined,verifiedName:business?.verified_name,verifiedLevel:business?.verified_level};
  }
 };
}
