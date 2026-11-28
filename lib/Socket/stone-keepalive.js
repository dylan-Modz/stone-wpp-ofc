// Count actual consecutive timer checks, not wall-clock time after an event-loop stall.
export function createKeepAliveHealth({maxMisses=3}={}){
 let started=false,misses=0,received=true;
 return {
  receive(){received=true;misses=0},
  tick(){
   if(started&&!received)misses++;else misses=0;
   started=true;received=false;
   return {misses,lost:misses>=maxMisses};
  }
 };
}
