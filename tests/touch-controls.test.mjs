import {test} from 'node:test';
import assert from 'node:assert/strict';
import '../touch-controls.js';
import '../online-view.js';
import '../physics.js';
const {touchSample,target,velocity,FRAME,TOUCH_MAX}=globalThis.AirRivalsControls;
const {ownPaddle}=globalThis.AirRivalsOnlineView;
test('finger velocity reflects travel and elapsed time, not catch-up distance',()=>{
  const first=touchSample(null,100,390,10);
  const slow=touchSample(first,103,390,10+FRAME);
  const fast=touchSample(first,128,390,10+FRAME);
  assert.equal(first.strikeSpeed,0);
  assert.ok(Math.abs(slow.strikeSpeed-3)<.001);
  assert.ok(Math.abs(fast.strikeSpeed-28)<.001);
  assert.strictEqual(touchSample(first,110,390,10.01),first);
  const move=velocity({x:45,y:390},target(slow.x,slow.y,0,slow.strikeSpeed));
  assert.equal(move.x,58);
  assert.equal(move.strikeSpeed,slow.strikeSpeed);
});
test('controls reject non-finite speeds and cap positive movement, on both ends',()=>{
  assert.deepEqual(target(120,50,0,Infinity),{x:120,y:271});
  assert.deepEqual(target(120,460,1,1e9),{x:120,y:219,strikeSpeed:TOUCH_MAX});
  assert.deepEqual(target(999,40,1,-1e9),{x:315,y:40,strikeSpeed:0});
  assert.equal(velocity({x:40,y:350},{x:300,y:350}).x,24);
});
test('both touch paddles close the distance sooner, without predicting a puck crossing',()=>{
  for(const flip of [false,true]){
    const body=(x,y)=>flip?{x:340-x,y:490-y}:{x,y};
    const p=body(110,410),d=body(280,300);
    const input={...body(240,370),strikeSpeed:36};
    const seen=ownPaddle(p,p,input,d,d,p,FRAME);
    const k=ownPaddle(p,p,body(240,370),d,d,p,FRAME);
    assert.ok(Math.hypot(seen.x-p.x,seen.y-p.y)>Math.hypot(k.x-p.x,k.y-p.y)+15);
    const close=body(110,361),through={...body(110,274),strikeSpeed:36};
    const stopped=ownPaddle(p,p,through,close,close,p,FRAME);
    assert.ok(Math.hypot(stopped.x-close.x,stopped.y-close.y)>=38);
    assert.ok((p.y-close.y)*(stopped.y-close.y)>0);
  }
});
test('a clear drag is drawn exactly at the newest touch even before a tick or a packet',()=>{
  for(const flip of [false,true]){
    const body=(x,y)=>flip?{x:340-x,y:490-y}:{x,y};
    const p=body(32,430),d=body(170,300);
    const input={...body(307,410),strikeSpeed:25};
    const shown=ownPaddle(p,p,input,d,d,p,0);
    assert.deepEqual({x:shown.x,y:shown.y},body(307,410));
    assert.deepEqual(velocity(p,input),{x:input.x-p.x,y:input.y-p.y,strikeSpeed:25});
  }
});
test('court-wide touch sweeps don’t clip the puck or cross the paddle boundaries',()=>{
  let seed=3488131;
  const r=()=>((seed=(Math.imul(seed,1664525)+1013904223)|0)>>>0)/4294967296;
  const body=(x,y,vx=0,vy=0)=>({x,y,vx,vy});
  let goals=0;
  for(let trial=0;trial<8;trial++){
    const p=body(170,410),e=body(170,80),d=body(170,245,1,3),s={stuck:0,release:null};
    let t1=target(p.x,p.y,0,0),t2=target(e.x,e.y,1,0);
    for(let i=0;i<500;i++){
      if(i%3===0){t1=target(25+r()*290,271+r()*194,0,r()*42);t2=target(25+r()*290,25+r()*194,1,r()*42);}
      const g=globalThis.AirRivalsPhysics.tick(d,p,e,velocity(p,t1),velocity(e,t2),s);
      for(const [seat,b] of [p,e].entries()){
        assert.ok(b.x>=24.9999&&b.x<=315.0001);
        assert.ok(b.y>=(seat?24.9999:270.9999)&&b.y<=(seat?219.0001:465.0001));
        assert.ok(Math.hypot(b.x-d.x,b.y-d.y)>=37.9999);
      }
      if(g){
        goals++;
        Object.assign(d,body(170,245,r()*2-1,g===1?3:-3));
        Object.assign(p,body(170,410));Object.assign(e,body(170,80));
        Object.assign(s,{stuck:0,release:null,contacts:[false,false]});
      }
    }
  }
  assert.ok(goals>0);
});
