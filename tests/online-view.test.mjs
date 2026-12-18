import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {Script} from 'node:vm';
import '../online-view.js';
import '../touch-controls.js';
const {sample,ownPaddle,safeToBlend}=globalThis.AirRivalsOnlineView;
const o=(x,y,vx=0,vy=0)=>({x,y,vx,vy});
const gap=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
const f=(t,p,d,e=o(170,80))=>({t,p,d,e});
test('a late command cannot manufacture a rebound before the server sees it',()=>{
  const a=f(100,o(170,430),o(170,379,0,8));
  const b=f(116,o(170,430),o(170,387,0,8));
  const c=f(133,o(170,421),o(170,381,0,-12));
  assert.strictEqual(sample([a,b],155),b);
  const paddle=ownPaddle(b.p,b.p,o(170,360),b.d,b.d,null,16.667);
  assert.ok(paddle.y<b.p.y&&gap(paddle,b.d)>=38);
  assert.ok(sample([a,b,c],146).d.y<b.d.y);
  assert.strictEqual(sample([a,b,c],155),c);
  assert.ok([a,b,c].every(s=>gap(s.p,s.d)>=38));
});
test('a diagonal interpolation grazing through the collision circle is rejected',()=>{
  const a=f(100,o(169,300),o(170,262.006));
  const b=f(116,o(171,300),o(170,262.006));
  assert.ok(gap(a.p,a.d)>38&&gap(b.p,b.d)>38);
  assert.equal(safeToBlend(a,b),false);
  assert.strictEqual(sample([a,b],128),a);
  assert.strictEqual(sample([a,b],136),b);
});
test('normal movement blends synchronized frames and never extrapolates',()=>{
  const a=f(100,o(150,420),o(170,250,0,12));
  const b=f(116,o(170,420),o(170,262,0,12));
  const draw=sample([a,b],128);
  assert.equal(draw.p.x,160);assert.equal(draw.d.y,256);
  assert.strictEqual(sample([a,b],250),b);
  assert.strictEqual(sample([a,f(170,b.p,b.d)],155),a);
  const local=ownPaddle(draw.p,b.p,o(160,280),draw.d,b.d,draw.p,16.667);
  assert.ok(local.y<draw.p.y&&gap(local,draw.p)<=24.001);
});
test('the browser loads the confirmed online renderer with no puck speculation in draw',()=>{
  const html=readFileSync(new URL('../index.html',import.meta.url),'utf8');
  assert.match(html,/<script src="\.\/online-view\.js\?v=[0-9.]+"><\/script>/);
  const draw=html.slice(html.indexOf('function draw(){'),html.indexOf('function pointer('));
  assert.match(draw,/sampleOnlineFrame\(netFrames,now\)/);
  assert.doesNotMatch(draw,/physicsSubstep|predictDisk|displayedDisk/);
  const core=[...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].at(-1)?.[1];
  assert.ok(core);new Script(core);
});

test('a fast touch from either player responds before the next packet without crossing the disk',()=>{
  const rotate=o=>({...o,x:340-o.x,y:490-o.y});
  const paddle=o(170,425),disk=o(170,372),target=o(170,272);
  for(const mirror of [x=>x,rotate]){
    const p=mirror(paddle),d=mirror(disk),t=mirror(target);
    const first=ownPaddle(p,p,t,d,d,p,16.667);
    assert.ok(gap(first,p)>14);assert.ok(gap(first,d)>=38);
    const second=ownPaddle(p,p,t,d,d,first,16.667);
    assert.ok(gap(second,d)>=38);
    assert.ok((second.y-d.y)*(p.y-d.y)>0);
    const newDisk=mirror(o(170,355));
    const continued=ownPaddle(p,p,t,newDisk,newDisk,second,16.667);
    assert.ok(gap(continued,p)>gap(second,p)&&gap(continued,newDisk)>=38);
  }
});
test('a finger already on screen at kickoff keeps control on both seats',()=>{
  const html=readFileSync(new URL('../index.html',import.meta.url),'utf8');
  const pointer=html.slice(html.indexOf('function pointer('),html.indexOf('c.onpointerdown='));
  const check=new Script(`
    ${pointer}
    for (const seat of [0,1]) {
      slot=seat;delay=40;const before=JSON.stringify(targets);let count=sent.length;
      const event={pointerId:1,pointerType:'touch',buttons:1,pressure:.5,clientX:108,clientY:402};
      pointer(event,true);
      if(!pointers.has(1)||JSON.stringify(targets)!==before||sent.length!==count)throw Error('kickoff capture');
      pointers.clear();delay=0;lastSend=0;pointer(event,false);
      const want=seat===0?{x:108,y:402}:{x:232,y:88};
      if(!pointers.has(1)||targets[seat].x!==want.x||targets[seat].y!==want.y||sent.length!==count+1)throw Error('seat '+seat);
    }
  `);
  const sent=[];
  check.runInNewContext({
    active:true,paused:false,mode:'online',authoritative:true,slot:0,delay:0,targets:[{},{}],
    pointers:new Map(),touchSamples:new Map(),controlTarget:globalThis.AirRivalsControls.target,touchSample:globalThis.AirRivalsControls.touchSample,c:{getBoundingClientRect:()=>({left:0,top:0,width:340,height:490}),setPointerCapture(){}},
    ws:{bufferedAmount:0},performance:{now:()=>30},lastSend:0,sent,
    send(type,payload){sent.push(payload)},clamp:(v,a,b)=>Math.max(a,Math.min(b,v))
  });
});
