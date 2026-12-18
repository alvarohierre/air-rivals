import {test} from 'node:test';
import assert from 'node:assert/strict';
import '../physics.js';

const {tick,substep}=globalThis.AirRivalsPhysics;
const body=(x,y,vx=0,vy=0)=>({x,y,vx,vy});
const idle={x:0,y:0};
const state=()=>({stuck:0,release:null});
const gap=(d,p)=>Math.hypot(d.x-p.x,d.y-p.y);
function hit(geometry,strikeSpeed){
  const d=body(170,300),p=body(170,338.01),e=body(170,80);
  const hits=[];
  assert.equal(tick(d,p,e,{x:0,y:-geometry,strikeSpeed},idle,state(),evt=>hits.push(evt)),0);
  assert.ok(gap(d,p)>=37.9999);
  return {speed:-d.vy,advance:300-d.y,hits:hits.length};
}
test('tap, normal and hard strikes have clearly distinct puck speeds and travel',()=>{
  let speed=-Infinity,advance=-Infinity;
  for(const geo of [1,3,8,16,24,42]){
    const h=hit(geo);
    assert.ok(h.speed>speed+.9,'outgoing speed increases with shot speed');
    assert.ok(h.advance>advance+.8,'first tick of travel also increases with shot speed');
    assert.equal(h.hits,1); speed=h.speed;advance=h.advance;
  }
  assert.ok(hit(1).speed<1.3);
  assert.ok(speed>15&&speed<=16.5);
});
test('measured strike speed caps geometry catch-up without compounding or exceeding it',()=>{
  assert.equal(hit(42,0).hits,0);
  assert.ok(Math.abs(hit(42,1).speed-hit(1).speed)<1e-8);
  assert.ok(Math.abs(hit(42,3).speed-hit(3).speed)<1e-8);
  assert.ok(Math.abs(hit(3,42).speed-hit(3).speed)<1e-8);
  assert.ok(Math.abs(hit(42,1000).speed-hit(42,42).speed)<1e-8);
  assert.equal(hit(8,-7).hits,0);
});
test('sustained facing paddle contact is not repeatedly boosted until it separates',()=>{
  const d=body(170,320),p=body(170,358.01),e=body(170,80),physics=state();
  let hits=0,sign=0;
  for(let i=0;i<4;i++){tick(d,p,e,{x:0,y:-42},idle,physics,()=>hits++);assert.ok(gap(d,p)>=37.9999);assert.ok(-d.vy<=15.6);}
  assert.equal(hits,1);
  // Let the disk pull away, and then use a new incoming shot.
  p.y+=10;
  tick(d,p,e,idle,idle,physics,()=>hits++);
  assert.equal(physics.contacts[0],false);
  d.y=p.y-39;d.vy=1.5;
  tick(d,p,e,{x:0,y:-3},idle,physics,()=>hits++);
  assert.equal(hits,2);
});
test('rejected corner push cannot add energy or report an accepted hit',()=>{
  const d=body(13,13),p=body(170,410),e=body(41,41),physics=state();
  let hits=0;
  const g=tick(d,p,e,idle,{x:-25,y:-25},physics,()=>hits++);
  assert.equal(g,0); assert.equal(hits,0);
  assert.equal(Math.hypot(d.vx,d.vy),0);assert.ok(gap(d,e)>=37.9999);
});
test('a grazing sweep over the same geometry remains much softer than a head-on hit',()=>{
  const d=body(170,262.01),p=body(169,300),e=body(170,80),hits=[];
  substep(d,p,e,{x:2,y:0,strikeSpeed:24},idle,evt=>hits.push(evt));
  assert.equal(hits.length,1);
  assert.ok(Math.hypot(d.vx,d.vy)<hit(24).speed*.20);
  assert.ok(gap(d,p)>=37.9999);
});
test('a hard follow-through lands on the very next tick without lifting or backing away',()=>{
  for(const flip of [false,true]){
    const d=body(170,flip?190:300),p=body(170,flip?410:338.01),e=body(170,flip?151.99:80);
    const physics=state(),striker=flip?e:p,sign=flip?1:-1,hits=[];
    const step=(strength)=>{
      const ctl={x:0,y:42*sign,strikeSpeed:strength};
      return tick(d,p,e,flip?idle:ctl,flip?ctl:idle,physics,event=>hits.push(event));
    };
    assert.equal(step(3),0);
    const soft=Math.hypot(d.vx,d.vy);
    assert.ok(soft>2&&soft<4);
    assert.ok(gap(d,striker)<38.01);
    assert.equal(hits.length,1);
    assert.equal(step(42),0);
    const hard=Math.hypot(d.vx,d.vy);
    assert.ok(hard>=15&&hard<=16.5);
    assert.ok(hard>soft*4);
    assert.ok(gap(d,striker)>=37.9999&&gap(d,striker)<38.01);
    assert.equal(hits.length,2);
    for(let i=0;i<5;i++){
      assert.equal(step(42),0);
      assert.ok(Math.hypot(d.vx,d.vy)<=hard);
    }
    assert.equal(hits.length,2);
  }
});
