import test from 'node:test';
import assert from 'node:assert/strict';
import {createKeepAliveHealth} from './stone-keepalive.js';
test('idle connection stays alive with server traffic alone',()=>{
 const h=createKeepAliveHealth();
 for(let i=0;i<10000;i++){assert.equal(h.tick().lost,false);h.receive()}
});
test('three consecutive missed checks required, traffic resets count',()=>{
 const h=createKeepAliveHealth();
 assert.deepEqual(h.tick(),{misses:0,lost:false});
 assert.deepEqual(h.tick(),{misses:1,lost:false});
 assert.deepEqual(h.tick(),{misses:2,lost:false});
 h.receive();assert.deepEqual(h.tick(),{misses:0,lost:false});
 assert.equal(h.tick().lost,false);assert.equal(h.tick().lost,false);
 assert.deepEqual(h.tick(),{misses:3,lost:true});
});
