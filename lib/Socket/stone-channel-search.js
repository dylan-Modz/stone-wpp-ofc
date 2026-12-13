import { decodeStoneChannelArgo } from './stone-channel-argo.js';
const DESKTOP='8422355807877290',WEB='26301059626252132';
const ROOT='xwa2_newsletters_directory_search';
const fail=code=>Object.assign(Error('Stone: '+code),{code});
export function directorySearchVariables(query,options={}){
 const searchText=typeof query==='string'?query.replace(/\s+/g,' ').trim():'';
 const limit=options.limit??10,categories=options.categories??[];
 if(!searchText||Array.from(searchText).length>100||!Number.isInteger(limit)||limit<1||limit>100||!Array.isArray(categories)||categories.length>20||categories.some(c=>typeof c!=='string'||!c||c.length>80))throw fail('channel_search_input');
 const cursor=options.startCursor;
 if(cursor!==undefined&&(typeof cursor!=='string'||cursor.length>2048))throw fail('channel_search_input');
 return {input:{search_text:searchText,categories,limit,...(cursor?{start_cursor:cursor}:{})},fetch_status_metadata:false};
}
function directoryPage(data,limit){
 const page=data?.[ROOT];
 if(!page||!Array.isArray(page.result))throw fail('channel_search_schema');
 const result=page.result.filter(row=>row&&typeof row.id==='string'&&/^\d{5,30}(?:@newsletter)?$/.test(row.id)&&typeof row.thread_metadata?.name?.text==='string'&&row.thread_metadata.name.text.trim()).slice(0,limit);
 if(page.result.length&&!result.length)throw fail('channel_search_schema');
 return {result,page_info:page.page_info??null};
}
async function request(socket,id,variables,timeout){
 const response=await socket.query({tag:'iq',attrs:{id:socket.generateMessageTag(),type:'get',to:'s.whatsapp.net',xmlns:'w:mex'},content:[{tag:'query',attrs:{query_id:id},content:Buffer.from(JSON.stringify({queryId:id,variables}),'utf8')}]},timeout);
 if(response?.attrs?.type==='error')throw fail('channel_search_rejected');
 const child=Array.isArray(response?.content)?response.content.find(n=>n.tag==='result'):null;
 const raw=child?.content;if(!child||!(typeof raw==='string'||raw instanceof Uint8Array)||!raw.length||raw.length>4*1024*1024)throw fail('channel_search_schema');
 let data;
 if(child.attrs?.format==='argo'){
  if(id!==DESKTOP)throw fail('channel_search_argo_schema');
  try{data=decodeStoneChannelArgo(id,typeof raw==='string'?Buffer.from(raw,'utf8'):raw)}catch{throw fail('channel_search_argo_schema')}
 }else{
  if(child.attrs?.format&&child.attrs.format!=='json')throw fail('channel_search_schema');
  let parsed;try{parsed=JSON.parse(typeof raw==='string'?raw:Buffer.from(raw).toString('utf8'))}catch{throw fail('channel_search_schema')}
  if(parsed.errors?.length)throw fail('channel_search_rejected');data=parsed.data;
 }
 return directoryPage(data,variables.input.limit);
}
export async function searchStoneNewsletterDirectory(socket,query,options={}){
 const variables=directorySearchVariables(query,options),deadline=Date.now()+18000;let last;
 // Desktop document has a matching binary wire schema. Web is an independent JSON fallback.
 for(const id of [DESKTOP,WEB]){
  const timeout=Math.min(10000,deadline-Date.now());if(timeout<=0)break;
  let timer;try{return await Promise.race([request(socket,id,variables,timeout),new Promise((_,reject)=>{timer=setTimeout(()=>reject(fail('channel_search_timeout')),timeout)})])}
  catch(e){last=e;if(e?.code==='channel_search_argo_schema')last=e}
  finally{clearTimeout(timer)}
 }
 throw last||fail('channel_search_unavailable');
}
