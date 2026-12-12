export function createStoneSyncQueries(socket){
 const phases=new Map();
 const onHistory=({syncType,progress,chunkOrder})=>{
  if(typeof syncType!=='number')return;
  const previous=phases.get(syncType)||{syncType};
  const p=typeof progress==='number'&&progress>=0&&progress<=100?progress:undefined;
  phases.set(syncType,{...previous,...(p===undefined?{}:{progress:p}),...(typeof chunkOrder==='number'?{chunkOrder}:{}),status:previous.status==='complete'?'complete':'syncing'});
 };
 const onStatus=({syncType,status,explicit})=>{
  if(typeof syncType!=='number')return;
  phases.set(syncType,{...phases.get(syncType),syncType,status,explicit});
 };
 socket.ev.on('messaging-history.set',onHistory);
 socket.ev.on('messaging-history.status',onStatus);
 socket.registerSocketEndHandler?.(()=>{socket.ev.off('messaging-history.set',onHistory);socket.ev.off('messaging-history.status',onStatus)});
 return {getHistorySyncProgress:()=>[...phases.values()].map(x=>({...x}))};
}
