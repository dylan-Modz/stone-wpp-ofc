import {randomUUID,randomBytes} from 'node:crypto';
import protobuf from 'protobufjs/minimal.js';
import {proto} from '../../Protocol/index.js';
import {generateWAMessageFromContent} from '../Utils/messages.js';
// Wire field verified against the public protocol definition (InteractiveMessage.bloksWidget = 8).
// A2UI surface format is experimental; rendering and actions depend on the receiving client.
const field=8,tag=(field<<3)|2;
const installKey=Symbol.for('stone.bloks.codec.v1');
function widgetObject(value){
 if(!value||typeof value!=='object')throw TypeError('Invalid Bloks widget');
 const out={};for(const k of ['uuid','data','type','fallback'])if(value[k]!=null){if(typeof value[k]!=='string')throw TypeError('Invalid Bloks '+k);out[k]=value[k]}
 return out
}
function encodeWidget(value,writer){const w=widgetObject(value);for(const [i,k] of ['uuid','data','type','fallback'].entries())if(w[k]!=null)writer.uint32(((i+1)<<3)|2).string(w[k]);return writer}
function decodeWidget(reader,end){const w={};while(reader.pos<end){const t=reader.uint32(),i=(t>>>3)-1;if(i>=0&&i<4&&(t&7)===2)w[['uuid','data','type','fallback'][i]]=reader.string();else reader.skipType(t&7)}if(reader.pos!==end)throw Error('Invalid Bloks length');return w}
export function installStoneBloksCodec(protocol=proto){
 const Type=protocol?.Message?.InteractiveMessage;
 if(!Type||Type[installKey]||Type.BloksWidget)return;
 const {encode,decode,fromObject,toObject}=Type;
 if([encode,decode,fromObject,toObject].some(f=>typeof f!=='function'))throw Error('Stone: unsupported interactive codec');
 Type.encode=function(m,w){const writer=encode.call(this,m,w);if(m?.bloksWidget!=null)encodeWidget(m.bloksWidget,writer.uint32(tag).fork()).ldelim();return writer};
 Type.decode=function(input,length){
  const reader=input instanceof protobuf.Reader?input:protobuf.Reader.create(input),start=reader.pos,end=length===undefined?reader.len:start+length;
  if(end>reader.len||end<start)throw Error('Invalid interactive length');
  const value=decode.call(this,reader,length);const scan=protobuf.Reader.create(reader.buf.subarray(start,end));
  while(scan.pos<scan.len){const t=scan.uint32();if(t===tag){const len=scan.uint32(),stop=scan.pos+len;if(stop>scan.len)throw Error('Invalid Bloks length');value.bloksWidget=decodeWidget(scan,stop)}else scan.skipType(t&7)}
  return value
 };
 Type.fromObject=function(obj){const out=fromObject.call(this,obj);if(obj?.bloksWidget!=null)out.bloksWidget=widgetObject(obj.bloksWidget);return out};
 Type.toObject=function(obj,options){const out=toObject.call(this,obj,options);if(obj?.bloksWidget!=null)out.bloksWidget=widgetObject(obj.bloksWidget);return out};
 Object.defineProperty(Type,installKey,{value:true});
}
// Flatten the nested component tree into stable IDs; sibling references are resolved after traversal.
export function buildBloksWidget(tree,{uuid=randomUUID(),fallback='',catalogId='https://a2ui.org/specification/v0_9/catalogs/basic/catalog.json',surfaceId='starcore-widget='+uuid,version='v0.9'}={}){
 const nodes=[],refs=new Map(),links=[];let serial=0;
 const walk=(v,id,depth)=>{
  if(!v||typeof v!=='object'||Array.isArray(v)||typeof v.component!=='string'||!v.component||depth>16||serial>200)throw TypeError('Invalid Bloks component tree');
  const {component,children,child,ref,...props}=v,node={id,component};nodes.push(node);
  if(ref){if(typeof ref!=='string'||refs.has(ref))throw TypeError('Duplicate Bloks ref');refs.set(ref,id)}
  for(const [k,value] of Object.entries(props)){
   if(['id','__proto__','prototype','constructor'].includes(k))continue;
   if(value&&typeof value==='object'&&!Array.isArray(value)&&typeof value.$ref==='string'&&Object.keys(value).length===1)links.push([node,k,value.$ref]);
   else if(value&&typeof value==='object'&&!Array.isArray(value)&&typeof value.component==='string')node[k]=walk(value,'n'+serial++,depth+1);
   else node[k]=value
  }
  if(Array.isArray(children)){
   if(children.length>20)throw RangeError('Stone: Bloks component '+id+' exceeds 20 children');
   node.children=children.map(c=>walk(c,'n'+serial++,depth+1));
  }
  else if(child)node.child=walk(child,'n'+serial++,depth+1);
  return id
 };
 walk(tree,'root',0);for(const [node,key,name] of links){if(!refs.has(name))throw TypeError('Unknown Bloks ref '+name);node[key]=refs.get(name)}
 const data=JSON.stringify({version,createSurface:{surfaceId,catalogId,components:nodes}});
 if(Buffer.byteLength(data)>64*1024)throw RangeError('Bloks widget too large');
 return {uuid,data,type:'im_a2ui',...(fallback?{fallback}:{})}
}
export async function sendBloksWidget(socket,jid,tree,options={}){
 if(typeof jid!=='string'||!/^\d+(?:-\d+)?@(g\.us|s\.whatsapp\.net|lid)$/.test(jid)||!socket.user?.id)throw TypeError('Invalid chat');
 installStoneBloksCodec();
 const widget=buildBloksWidget(tree,options),content={interactiveMessage:{body:{text:options.bodyText||''},nativeFlowMessage:{messageParamsJson:''},bloksWidget:widget},messageContextInfo:{messageSecret:randomBytes(32)}};
 // Retain the envelope that reached the recipient's A2UI validator; standalone widgets rendered unsupported.
 // Verify the actual serialized message before relaying, so no silent fallback to plain text.
 const wire=proto.Message.encode(content).finish(),decoded=proto.Message.decode(wire);
 if(decoded.interactiveMessage?.bloksWidget?.data!==widget.data)throw Error('Stone: Bloks wire encoding failed');
 const msg=generateWAMessageFromContent(jid,content,{userJid:socket.user.id,...(options.quoted?{quoted:options.quoted}:{})});
 const final=proto.Message.decode(proto.Message.encode(msg.message).finish());
 if(final.interactiveMessage?.bloksWidget?.data!==widget.data||!final.interactiveMessage?.nativeFlowMessage)throw Error('Stone: Bloks lost before relay');
 await socket.relayMessage(jid,msg.message,{messageId:msg.key.id});return msg
}
