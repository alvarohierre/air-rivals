/* The online view is a playback of confirmed states, not a second simulation. */
(() => {
  const R=38, BUFFER=20, KEYS=['p','e','d'];
  const dist=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
  const mix=(a,b,t)=>a+(b-a)*t;
  function closest(x,y,dx,dy){
    const l=dx*dx+dy*dy;
    const t=l?Math.max(0,Math.min(1,-(x*dx+y*dy)/l)):0;
    return Math.hypot(x+t*dx,y+t*dy);
  }
  function safeToBlend(a,b){
    for(const k of ['p','e']){
      const x=a.d.x-a[k].x,y=a.d.y-a[k].y;
      const ex=b.d.x-b[k].x,ey=b.d.y-b[k].y;
      if(closest(x,y,ex-x,ey-y)<R-0.001)return false;
    }
    return true;
  }
  function sample(frames,now){
    if(!frames.length)return null;
    const at=now-BUFFER;
    let a=frames[0], b=null;
    for(let i=1;i<frames.length;i++){
      if(frames[i].t>at){b=frames[i];break;}
      a=frames[i];
    }
    // Never invent a hit, even on a burst of packets or when a packet was late.
    // If a straight blend would cut through a paddle, keep the full previous
    // state until the next confirmed state reaches its playback time.
    if(!b||a.t>=at||b.t-a.t>48||!safeToBlend(a,b))return a;
    const w=(at-a.t)/(b.t-a.t),out={};
    for(const k of KEYS)out[k]={...b[k],x:mix(a[k].x,b[k].x,w),y:mix(a[k].y,b[k].y,w)};
    return out;
  }
  function advance(from,to,limit){
    const dx=to.x-from.x,dy=to.y-from.y;
    const k=Math.min(1,limit/(Math.hypot(dx,dy)||1));
    return {...from,x:from.x+dx*k,y:from.y+dy*k};
  }
  function stopAtDisk(from,to,center){
    const x=from.x-center.x,y=from.y-center.y,dx=to.x-from.x,dy=to.y-from.y;
    const l=dx*dx+dy*dy,c=x*x+y*y-R*R,b=x*dx+y*dy,disc=b*b-l*c;
    if(c<-.04)return from;
    if(!l||b>=0||disc<0)return to;
    const edge=(-b-Math.sqrt(disc))/l;
    if(edge>1)return to;
    const k=Math.max(0,edge-.0005);
    return {...to,x:from.x+dx*k,y:from.y+dy*k};
  }
  function directTouchPaddle(confirmed,target,puck,latestPuck){
    if(!target||!Number.isFinite(target.strikeSpeed)||dist(confirmed,puck)<R-.01)return confirmed;
    // Render the last touch on the very next paint, with no speed or
    // prediction-distance ramp. Only a confirmed puck may block the path.
    let to=stopAtDisk(confirmed,{...confirmed,x:target.x,y:target.y},puck);
    if(latestPuck&&dist(confirmed,latestPuck)>=R-.005)to=stopAtDisk(confirmed,to,latestPuck);
    return to;
  }
  function ownPaddle(confirmed,latest,target,puck,latestPuck,previous,dt){
    if(!target||!latest)return confirmed;
    if(dist(confirmed,puck)<R-.01)return confirmed;
    // Predict the player's paddle, never the disk. Use the same rule for both
    // seats. Sweep against the confirmed disk so a fast swipe cannot draw
    // the paddle on the far side of the disk before the server sees the hit.
    if(Number.isFinite(target.strikeSpeed))return directTouchPaddle(confirmed,target,puck,latestPuck);
    const capped=previous&&dist(previous,latest)<124?previous:latest;
    let from=stopAtDisk(confirmed,capped,puck);
    if(latestPuck&&dist(from,latestPuck)>=R-.005&&dist(confirmed,latestPuck)>=R-.005){
      from=stopAtDisk(confirmed,from,latestPuck);
    }
    const maxMove=24*Math.max(0,Math.min(34,dt))/16.667;
    const gap=Math.max(0,dist(confirmed,puck)-60);
    const lead=56+Math.min(36,gap*.45);
    let to=advance(latest,advance(from,target,maxMove),lead);
    to=stopAtDisk(from,to,puck);
    to=stopAtDisk(confirmed,to,puck);
    if(latestPuck&&dist(confirmed,latestPuck)>=R-.005){
      to=stopAtDisk(confirmed,to,latestPuck);
    }
    return to;
  }
  globalThis.AirRivalsOnlineView=Object.freeze({sample,ownPaddle,directTouchPaddle,safeToBlend});
})();
