import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import '../physics.js';

const html=readFileSync(new URL('../index.html',import.meta.url),'utf8');
const start=html.indexOf('function cpuPocketTarget(');
const end=html.indexOf('function disk(',start);
assert(start>=0&&end>start,'the tested IA policy is the one used by the served game');
const code=new vm.Script(html.slice(start,end));
const tick=new vm.Script('step()');
const clamp=(v,l,h)=>Math.max(l,Math.min(h,v));
function move(o,t,s){
  const dx=t.x-o.x,dy=t.y-o.y,k=Math.min(1,s/(Math.hypot(dx,dy)||1));
  o.vx=dx*k;o.vy=dy*k;o.x+=o.vx;o.y+=o.vy;
}
const body=(x,y,vx=0,vy=0)=>({x,y,vx,vy});
function match(d,e,speed=3.5,mode='cpu'){
  const ctx=vm.createContext({
    physicsTick:globalThis.AirRivalsPhysics.tick,clamp,move,active:true,paused:false,
    delay:0,mode,authoritative:false,slot:0,speed,keyboardMove(){},onPhysicsHit(){},
    goal(){ctx.goals++;ctx.active=false;},goals:0,p:body(170,410),e,d,
    physicsState:{stuck:0,release:null},targets:[{x:170,y:410},{x:e.x,y:e.y}],
  });
  code.runInContext(ctx);
  return ctx;
}
test('the AI releases a genuinely pinned upper corner across both sides and AI speeds',()=>{
  for(const mirror of [false,true])for(const speed of [2,3.5,5.5,8]){
    const x=mirror?13:327,px=mirror?44:296;
    const c=match(body(x,13),body(px,37),speed);
    let sawRelease=false,cpuAfter=0;
    for(let i=0;i<125;i++){
      const before={...c.d};tick.runInContext(c);
      if(c.physicsState.release){
        sawRelease=true;
        assert.ok(Math.hypot(c.d.x-before.x,c.d.y-before.y)<=2.6501);
        assert.equal(c.d.vx,0);assert.equal(c.d.vy,0);
      }else if(sawRelease)cpuAfter++;
      assert.ok(Math.hypot(c.d.x-c.e.x,c.d.y-c.e.y)>=37.9999);
    }
    assert.ok(sawRelease&&cpuAfter>=15);
    assert.ok(c.d.y>114||c.d.x>80&&c.d.x<260);
    assert.equal(c.goals,0);
  }
});
test('AI recovers slow pucks outside the shared exact-corner threshold',()=>{
  for(const mirror of [false,true])for(const x of [271,282,296,310,327])for(const y of [15,48,70,94,105])for(const speed of [2,3.5,8]){
    const pos=mirror?340-x:x, red=mirror?pos+30:pos-30;
    const c=match(body(pos,y),body(red,y+30),speed);
    for(let i=0;i<125;i++)tick.runInContext(c);
    assert.ok(c.d.y>=112||c.d.x>=80&&c.d.x<=260,`still in pocket: ${pos},${y}, ${speed}, ${c.d.x},${c.d.y}`);
  }
});
test('AI detects a pinned puck even if collisions keep its velocity nonzero',()=>{
  const c=match(body(318,54,4,0),body(288,80));
  const arm=new vm.Script('for(let j=0;j<23;j++)cpuPocketTarget(d,e,physicsState,true);');
  arm.runInContext(c);
  assert.ok(c.physicsState.release);
  assert.ok(c.physicsState.release.y>c.d.y);
});
test('a moving shot crossing the pocket does not trigger a protected release',()=>{
  const c=match(body(307,60,-3,3),body(271,112));
  for(let i=0;i<16;i++){
    c.d.x-=3;c.d.y+=3;vm.runInContext('cpuPocketTarget(d,e,physicsState,true)',c);
    assert.equal(c.physicsState.release,null);
  }
});
test('the widened anti-pin rule is not applied in local two-player mode',()=>{
  const c=match(body(289,60),body(247,67),3.5,'local');
  for(let i=0;i<80;i++)tick.runInContext(c);
  assert.equal(c.physicsState.release,null);
  assert.equal(c.d.x,289);assert.equal(c.d.y,60);
});
