import {wireTypes} from './stone-channel-argo-schema.js';
// Bounded decoder for the WhatsApp Argo newsletter schemas. Unknown or incomplete
// responses fail closed; never scan raw bytes for role strings.
const fail=()=>{throw Object.assign(Error('channel_argo_decode'),{code:'channel_argo_decode'})};
class Reader{
 constructor(bytes){this.bytes=bytes;this.pos=0}
 get remaining(){return this.bytes.length-this.pos}
 byte(){if(!this.remaining)fail();return this.bytes[this.pos++]}
 take(n){if(!Number.isSafeInteger(n)||n<0||n>this.remaining)fail();const v=this.bytes.subarray(this.pos,this.pos+n);this.pos+=n;return v}
 label(){let n=0,scale=1;for(let i=0;i<8;i++){const b=this.byte();n+=(b&127)*scale;if(!Number.isSafeInteger(n))fail();if(!(b&128))return n%2?-(n+1)/2:n/2;scale*=128}fail()}
 peek(){const p=this.pos,n=this.label();this.pos=p;return n}
}
const labeled=w=>['STRING','BYTES','BOOLEAN','ARRAY','NULLABLE'].includes(w.type)||(w.type==='BLOCK'&&labeled(w.of));
export function decodeStoneChannelArgo(id,bytes){
 const schema=wireTypes[id];if(!schema||!(bytes instanceof Uint8Array)||!bytes.length||bytes.length>4*1024*1024)fail();
 const reader=new Reader(bytes),flags=reader.byte();
 // Self-describing values are not used for the fixed-schema queries here.
 if(flags&0xc2)fail();
 const inline=!!(flags&1),slices=[];let core=reader;
 if(!inline){while(reader.remaining){if(slices.length>=128)fail();slices.push(reader.take(reader.label()))}if(!slices.length)fail();core=new Reader(slices.pop())}
 const blocks=new Map(),decoder=new TextDecoder('utf-8',{fatal:true});let cursor=0,budget=100000;
 const block=(key,dedupe,inCore=false)=>{if(blocks.has(key))return blocks.get(key);if(!inline&&!inCore&&cursor>=slices.length)fail();const b={reader:inline||inCore?core:new Reader(slices[cursor++]),dedupe:dedupe&&!(flags&32),seen:[]};blocks.set(key,b);return b};
 const string=(b,asBytes=false)=>{const n=core.label();if(n<=-4&&b.dedupe){const old=b.seen[-n-4];if(old===undefined||asBytes!==(old instanceof Uint8Array))fail();return old}const bytes=b.reader.take(n),v=asBytes?bytes:decoder.decode(bytes);if(!asBytes&&(flags&16)&&b.reader.byte()!==0)fail();if(b.dedupe)b.seen.push(v);return v};
 const count=()=>{const n=core.label();if(!Number.isSafeInteger(n)||n<0||n>10000)fail();return n};
 const present=(w,absent)=>{if(labeled(w)){if(core.peek()===absent){core.label();return false}return true}const n=core.label();if(n===absent)return false;if(n!==0)fail();return true};
 function desc(depth){if(depth>40||--budget<0)fail();const n=core.label();switch(n){case -1:return null;case 0:return false;case 1:return true;case 2:{const len=count(),b=block('String',true),o=Object.create(null);for(let i=0;i<len;i++){const k=string(b);if(Object.hasOwn(o,k))fail();o[k]=desc(depth+1)}return o}case 3:{const len=count(),a=[];for(let i=0;i<len;i++)a.push(desc(depth+1));return a}case 4:return string(block('String',true));case 5:return string(block('Bytes',true),true);case 6:return block('Int',false).reader.label();case 7:{const a=block('Float',false).reader.take(8);return new DataView(a.buffer,a.byteOffset,8).getFloat64(0,true)}default:fail()}}
 function read(w,b=null,depth=0){
  if(depth>40||--budget<0)fail();
  switch(w.type){
   case 'BLOCK':return read(w.of,block(w.key,w.dedupe,w.of.type==='BOOLEAN'),depth+1);
   case 'STRING':return string(b||block('String',true));
   case 'BYTES':return string(b||block('Bytes',true),true);
   case 'BOOLEAN':{const n=core.label();if(n!==0&&n!==1)fail();return n===1}
   case 'VARINT':return (b?.reader||core).label();
   case 'NULLABLE':{if(!present(w.of,-1))return null;return read(w.of,b,depth+1)}
   case 'ARRAY':{const len=count(),a=[];for(let i=0;i<len;i++)a.push(read(w.of,b,depth+1));return a}
   case 'RECORD':{const o=Object.create(null);for(const f of w.fields){if(f.omittable&&!present(f.of,-2))continue;o[f.name]=read(f.of,null,depth+1)}return o}
   case 'DESC':case 'EXTENSIONS':return desc(depth+1);
   // An actual GraphQL error or unsupported wire kind cannot grant authorization.
   default:fail()
  }
 }
 const root=read(schema);if(core.remaining||cursor!==slices.length||[...blocks.values()].some(b=>b.reader!==core&&b.reader.remaining))fail();
 if(!root||root.errors?.length||!root.data)fail();return root.data;
}
