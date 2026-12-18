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
  function ownPaddle(confirmed,latest,target,puck,latestPuck){
    if(!target||!latest)return confirmed;
    // Allow a small immediate response well away from play; in the contact
    // area, only show the paddle and disk from the same confirmed frame.
    const threat=Math.min(dist(confirmed,puck),dist(confirmed,latestPuck),dist(latest,puck),dist(latest,latestPuck));
    const maxLead=Math.min(14,Math.max(0,(threat-100)*.3));
    if(!maxLead)return confirmed;
    const dx=target.x-confirmed.x,dy=target.y-confirmed.y,d=Math.hypot(dx,dy);
    if(!d)return confirmed;
    const s=Math.min(1,maxLead/d),mx=dx*s,my=dy*s;
    if([puck,latestPuck].some(o=>closest(confirmed.x-o.x,confirmed.y-o.y,mx,my)<90))return confirmed;
    return {...confirmed,x:confirmed.x+mx,y:confirmed.y+my};
  }
  globalThis.AirRivalsOnlineView=Object.freeze({sample,ownPaddle,safeToBlend});
})();
