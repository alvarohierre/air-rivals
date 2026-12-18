/* Court coordinates and per-tick movement, shared by client and online rooms. */
(() => {
  const FRAME=1000/60, TOUCH_MAX=42;
  const clamp=(n,lo,hi)=>Math.max(lo,Math.min(hi,n));
  function target(x,y,seat,strikeSpeed){
    const t={x:clamp(x,25,315),y:clamp(y,seat?25:271,seat?219:465)};
    if(Number.isFinite(strikeSpeed))t.strikeSpeed=clamp(strikeSpeed,0,TOUCH_MAX);
    return t;
  }
  function touchSample(previous,x,y,t){
    const dt=previous?t-previous.t:0;
    if(!previous||dt<0)return {x,y,t,strikeSpeed:0};
    // Keep the older sample for sub-4 ms events so rounding / the coalesced
    // events' shared timestamp can't manufacture a violent strength spike.
    if(dt<4)return previous;
    const strikeSpeed=clamp(Math.hypot(x-previous.x,y-previous.y)*FRAME/dt,0,TOUCH_MAX);
    return {x,y,t,strikeSpeed};
  }
  function velocity(o,t,standard=24){
    const touch=Number.isFinite(t.strikeSpeed);
    // Touch requests a position, not a velocity. Collision still sweeps all
    // the way from the old position, and measured shot strength stays capped.
    const cap=touch?Infinity:standard;
    const dx=t.x-o.x,dy=t.y-o.y,scale=Math.min(1,cap/(Math.hypot(dx,dy)||1));
    const out={x:dx*scale,y:dy*scale};
    if(touch)out.strikeSpeed=clamp(t.strikeSpeed,0,TOUCH_MAX);
    return out;
  }
  globalThis.AirRivalsControls=Object.freeze({FRAME,TOUCH_MAX,target,touchSample,velocity});
})();
