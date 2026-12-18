import {test} from 'node:test';
import assert from 'node:assert/strict';
import worker,{Room} from '../server/worker.js';
class Socket{
  constructor(){this.readyState=1;this.out=[]}
  send(msg){this.out.push(JSON.parse(msg))}
  serializeAttachment(state){this.state=state}
  deserializeAttachment(){return this.state}
  close(){this.readyState=3}
}
test('new private rooms run one authoritative game with symmetric inputs for both seats',async()=>{
  const timers=new Set(),existing=[];
  const room=new Room({acceptWebSocket:s=>existing.push(s),getWebSockets:()=>existing});
  const NativeResponse=globalThis.Response, nativeInterval=globalThis.setInterval, nativeClear=globalThis.clearInterval;
  globalThis.WebSocketPair=class{constructor(){this[0]=new Socket();this[1]=new Socket()}};
  globalThis.Response=class{constructor(body,options){this.body=body;Object.assign(this,options)}};
  globalThis.setInterval=fn=>(timers.add(fn),fn);
  globalThis.clearInterval=fn=>timers.delete(fn);
  try{
    const req=new Request('https://air-rivals.test/room/5357Q',{headers:{upgrade:'websocket'}});
    assert.equal((await room.fetch(req)).status,101);
    assert.equal((await room.fetch(req)).status,101);
    assert.equal((await room.fetch(req)).status,409);
    const [left,right]=existing;
    for(const [i,s] of existing.entries()){
      assert.deepEqual(s.out.filter(m=>m.type==='welcome').at(-1),{type:'welcome',slot:i,authoritative:true});
      assert.ok(s.out.some(m=>m.type==='players'&&m.count===2));
      assert.ok(!s.out.some(m=>m.type==='resumeToken'));
    }
    const [clock]=timers;
    for(let i=0;i<182;i++)clock();
    await room.webSocketMessage(left,JSON.stringify({type:'input',payload:{x:309,y:272}}));
    await room.webSocketMessage(right,JSON.stringify({type:'input',payload:{x:31,y:218}}));
    for(let i=0;i<15;i++)clock();
    const l=left.out.filter(m=>m.type==='state').at(-1).payload,r=right.out.filter(m=>m.type==='state').at(-1).payload;
    assert.deepEqual(l,r);assert.ok(l.p.x>270&&l.e.x<80);assert.ok(l.p.y<320&&l.e.y>170);
    left.close();await room.webSocketClose(left);
    assert.equal(timers.size,0);
    assert.ok(right.out.some(m=>m.type==='players'&&m.count===1));
  }finally{
    globalThis.Response=NativeResponse;globalThis.setInterval=nativeInterval;globalThis.clearInterval=nativeClear;delete globalThis.WebSocketPair;
  }
});
test('worker advertises symmetric private rooms at the existing health endpoint',async()=>{
  const res=await worker.fetch(new Request('https://air-rivals.test/'),{});
  assert.equal(await res.text(),'Air Rivals server');
  assert.equal(res.headers.get('x-air-rivals-private-rooms'),'authoritative-v1');
});
