import {test} from 'node:test';
import assert from 'node:assert/strict';
import '../touch-controls.js';
import '../online-view.js';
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
  assert.equal(move.x,TOUCH_MAX);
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
