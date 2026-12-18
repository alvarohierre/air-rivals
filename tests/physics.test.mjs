import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {Script} from 'node:vm';
import '../physics.js';
import worker from '../server/worker.js';
const {tick,substep,displayedDisk,displayCrosses}=globalThis.AirRivalsPhysics;
const body=(x,y,vx=0,vy=0)=>({x,y,vx,vy});
const idle={x:0,y:0};
const state=()=>({stuck:0,release:null});
const gap=(d,o)=>Math.hypot(d.x-o.x,d.y-o.y);
test('a fast paddle moving into an oncoming puck produces a real bounce',()=>{
  const p=body(170,427),e=body(170,80),d=body(170,373,0,14),m=state();
  const hits=[];
  assert.equal(tick(d,p,e,{x:0,y:-24},idle,m,e=>hits.push(e)),0);
  assert.ok(d.vy<0);
  assert.ok(d.y<p.y);
  assert.ok(gap(d,p)>=37.9999);
  assert.ok(hits.filter(e=>e.o===p).length>0);
});
test('a realistic grazing sweep is found when neither endpoint overlaps',()=>{
  const p=body(169,300),e=body(170,80),d=body(170,262.01);
  const hits=[];
  assert.ok(gap(d,p)>38);
  assert.ok(gap(d,body(171,300))>38);
  assert.equal(substep(d,p,e,{x:2,y:0},idle,e=>hits.push(e)),0);
  assert.ok(hits.length>0);
  assert.ok(d.vy<0);
  assert.ok(gap(d,p)>=37.9999);
});
test('corner release is gradual, legal and cannot be blocked by a held paddle',()=>{
  for(const [x,y,px,py] of [[13,13,40,40],[327,13,300,40],[13,477,40,450],[327,477,300,450]]){
    const p=y<245?body(170,410):body(px,py),e=y<245?body(px,py):body(170,80),d=body(x,y),m=state();
    let began=false,finished=false;
    for(let i=0;i<140;i++){
      const before={...d},held=y<245?e:p;
      const vx=px-held.x,vy=py-held.y,fac=Math.min(1,24/(Math.hypot(vx,vy)||1));
      const v={x:vx*fac,y:vy*fac};
      const g=tick(d,p,e,y<245?idle:v,y<245?v:idle,m);
      assert.equal(g,0);
      assert.ok(gap(d,p)>=37.9999&&gap(d,e)>=37.9999);
      assert.ok(d.x>=13&&d.x<=327&&d.y>=13&&d.y<=477);
      if(m.release)began=true;
      if(began){assert.ok(gap(d,before)<=3.01);assert.ok(Math.hypot(d.vx,d.vy)<=3.001);}
      if(began&&!m.release){finished=true;break;}
    }
    assert.ok(began&&finished);
    assert.ok(gap(d,{x,y})>60);
  }
});
test('a central goal counts in both directions and side rail bounces do not count',()=>{
  const p=body(280,355),e=body(280,115);
  assert.equal(tick(body(170,-10,0,-12),p,e,idle,idle,state()),1);
  assert.equal(tick(body(170,500,0,12),p,e,idle,idle,state()),2);
  const d=body(60,14,0,-12);
  assert.equal(tick(d,p,e,idle,idle,state()),0);assert.ok(d.y>=13&&d.vy>0);
});
test('render projection avoids the predicted paddle and detects a cross-through',()=>{
  const p=body(170,400),e=body(170,90),anchor=body(170,353);
  const out=displayedDisk(body(170,395),p,e,anchor);
  assert.ok(gap(out,p)>=38);
  assert.ok(out.y<p.y);
  assert.ok(displayCrosses(anchor,body(170,450),p,e));
  assert.ok(!displayCrosses(anchor,body(140,365),p,e));
});
test('worker health exposes version without changing body',async()=>{
  const r=await worker.fetch(new Request('https://worker.test/'),{});
  assert.equal(await r.text(),'Air Rivals server');
  assert.equal(r.headers.get('x-air-rivals-physics'),'impact-v2');
});

test('served HTML loads canonical physics before valid inline gameplay JS',()=>{
  const html=readFileSync(new URL('../index.html',import.meta.url),'utf8');
  assert.match(html,/<script src="\.\/physics\.js\?v=[0-9.]+"><\/script><script src="\.\/online-view\.js\?v=[0-9.]+"><\/script><script>/);
  const scripts=[...html.matchAll(/<script(?: [^>]*)?>([\s\S]*?)<\/script>/g)];
  assert.ok(scripts.length>=3);
  for(const [,body] of scripts)new Script(body);
});
