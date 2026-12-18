/* Shared by the browser and the authoritative room. Distances are in court pixels. */
(() => {
  const R=38, SEP=38.002, SUB=12, MAX=16.5, STRIKE_MAX=42, REARM=41.5, EPS=1e-8;
  const clamp=(n,lo,hi)=>Math.max(lo,Math.min(hi,n));
  const dist2=(x,y)=>x*x+y*y;
  const overlapping=(d,o)=>dist2(d.x-o.x,d.y-o.y)<(R-1e-6)**2;
  const goal=d=>d.x>=123&&d.x<=217&&(d.y<=-13||d.y>=503)?(d.y<0?1:2):0;
  function limit(d){
    const s=Math.hypot(d.vx,d.vy);
    if(s>MAX){d.vx*=MAX/s;d.vy*=MAX/s;}
  }
  function walls(d){
    if(d.x<13){d.x=13;if(d.vx<0)d.vx*=-.92;}
    if(d.x>327){d.x=327;if(d.vx>0)d.vx*=-.92;}
    for(const y of [0,490])for(const x of [110,230]){
      const dx=d.x-x,dy=d.y-y,l=Math.hypot(dx,dy);
      if(l>=13)continue;
      const nx=l>EPS?dx/l:0,ny=l>EPS?dy/l:y===0?1:-1;
      d.x=x+nx*13.01;d.y=y+ny*13.01;
      const v=d.vx*nx+d.vy*ny;
      if(v<0){d.vx-=1.86*v*nx;d.vy-=1.86*v*ny;}
    }
    if(d.x<=110||d.x>=230){
      if(d.y<13){d.y=13;if(d.vy<0)d.vy*=-.92;}
      if(d.y>477){d.y=477;if(d.vy>0)d.vy*=-.92;}
    }else if(d.y<0||d.y>490){
      if(d.x<123){d.x=123;if(d.vx<0)d.vx*=-.86;}
      if(d.x>217){d.x=217;if(d.vx>0)d.vx*=-.86;}
    }
  }
  // Contact of relative motion of two circles, including glancing crossings
  // where neither endpoint overlaps. A touching pair moving apart is not a hit.
  function contact(x,y,dx,dy){
    const c=dist2(x,y)-R*R,b=x*dx+y*dy,a=dist2(dx,dy);
    if(c<-EPS)return 0;
    if(b>=-EPS||a<EPS)return null;
    const disc=b*b-a*c;
    if(disc<0)return null;
    const t=(-b-Math.sqrt(disc))/a;
    return t>=-EPS&&t<=1+EPS?clamp(t,0,1):null;
  }
  // Transfer more of fast strikes than slow taps, with a smooth roll-off.
  // The paddle normal matters: a sideways graze is not a full-power shot.
  function strikeVelocity(v,nx,ny){
    const x=v.x*SUB,y=v.y*SUB,speed=Math.hypot(x,y);
    const ratio=Number.isFinite(v.strikeSpeed)&&speed>EPS?
      Math.min(1,clamp(v.strikeSpeed,0,STRIKE_MAX)/speed):1;
    return (x*nx+y*ny)*ratio;
  }
  function strikeTransfer(speed){
    return 1.16*speed/(1+speed/20);
  }
  /**
   * Advance one of twelve pieces of a physics tick. Paddles are moved here
   * too, so a wall pinch can stop a paddle instead of jumping the disk.
   */
  function substep(d,p,e,dp,de,onHit,contacts=[false,false]){
    const start={...d},events=[];
    const starts=[[p,dp,p.x,p.y,0,p.x,p.y],[e,de,e.x,e.y,1,e.x,e.y]];
    for(const [o,,x,y,id] of starts)if(dist2(d.x-x,d.y-y)>REARM**2)contacts[id]=false;
    const beforeP=contacts[0],beforeE=contacts[1];
    let at=0;
    for(let i=0;i<4&&at<1-EPS;i++){
      const left=1-at;
      let first=null;
      for(const row of starts){
        const [o,v,x,y]=row,cx=x+v.x*at,cy=y+v.y*at;
        const t=contact(d.x-cx,d.y-cy,(d.vx/SUB-v.x)*left,(d.vy/SUB-v.y)*left);
        if(t!==null&&(!first||t<first.t))first={t,row};
      }
      if(!first){d.x+=d.vx/SUB*left;d.y+=d.vy/SUB*left;break;}
      const t=left*first.t;
      d.x+=d.vx/SUB*t;d.y+=d.vy/SUB*t;at+=t;
      const [o,v,x,y,id]=first.row, cx=x+v.x*at,cy=y+v.y*at;
      const dx=d.x-cx,dy=d.y-cy,l=Math.hypot(dx,dy);
      const nx=l>EPS?dx/l:0,ny=l>EPS?dy/l:y>245?-1:1;
      d.x=cx+nx*SEP;d.y=cy+ny*SEP;
      const normal=d.vx*nx+d.vy*ny, striker=strikeVelocity(v,nx,ny);
      const impact=normal-striker;
      // A sustained push spends its strength once. If the gesture gets
      // stronger while still touching, transfer only the extra strength,
      // immediately, without requiring the paddle to back away first.
      if(impact<-EPS){
        const spent=contacts[id],transfer=strikeTransfer(Math.max(0,striker));
        const first=spent===false;
        const extra=first?transfer:transfer-spent;
        const rebound=.82*Math.max(0,-normal+Math.min(0,striker)*1.6);
        const impulse=first?rebound+transfer-normal:(extra>.15?extra:0);
        if(impulse>EPS){
          events.push({o,impact,vy:d.vy,x:d.x,y:d.y});
          d.vx+=impulse*nx;d.vy+=impulse*ny;limit(d);
          contacts[id]=transfer;
        }
      }
      // For the remainder of this sweep, a paddle cannot outrun the
      // puck through its face. Remove only the inward excess; this keeps
      // tangential movement and avoids repeated zero-time contacts.
      const excess=v.x*nx+v.y*ny-(d.vx*nx+d.vy*ny)/SUB;
      if(excess>EPS){
        const slid={...v,x:v.x-excess*nx,y:v.y-excess*ny};
        first.row[1]=slid;first.row[2]=cx-slid.x*at;first.row[3]=cy-slid.y*at;
      }
      // Ensure forward progress after tangency without skipping the rest.
      at=Math.min(1,at+1e-7);
    }
    const beforeWalls={x:d.x,y:d.y};
    walls(d);
    const clampedByWall=Math.hypot(d.x-beforeWalls.x,d.y-beforeWalls.y)>EPS;
    for(const [o,v,x,y,id] of starts){
      o.x=x+v.x;o.y=y+v.y;
      // A long touch sweep may slide tangentially along the puck. Keep its
      // endpoint in the allowed half before resolving any wall compression.
      if(Number.isFinite(v.strikeSpeed)){
        o.x=clamp(o.x,25,315);o.y=clamp(o.y,id?25:271,id?219:465);
      }
    }
    let blocked=false;
    // Simultaneous wall+paddle constraint: do not project through the wall
    // and do not relocate the puck to the opposite side of the paddle.
    if(overlapping(d,p)||overlapping(d,e)){
      for(const [o,,,,,x,y] of starts)if(overlapping(d,o)){o.x=x;o.y=y;blocked=clampedByWall;}
      if(overlapping(d,p)||overlapping(d,e)){
        d.x=start.x;d.y=start.y;
        for(const [o,,,,,x,y] of starts)if(overlapping(d,o)){o.x=x;o.y=y;}
      }
      // A pinned collision does not score, build energy or count as a save.
      if(blocked){
        // Discard the failed strike, keeping only damped incoming momentum.
        const wallBounce={...beforeWalls,vx:start.vx,vy:start.vy};walls(wallBounce);
        d.vx=wallBounce.vx*.35;d.vy=wallBounce.vy*.35;
        contacts[0]=beforeP;contacts[1]=beforeE;
      }
    }
    if(!blocked&&onHit)for(const hit of events)onHit(hit);
    return blocked?0:goal(d);
  }
  function slowAtRail(d){
    const speed=Math.hypot(d.vx,d.vy);
    return ((d.x<43||d.x>297)&&(d.y<43||d.y>447)&&speed<2)||
      ((d.x<17||d.x>323||d.y<17||d.y>473)&&speed<.25);
  }
  function releaseStep(d,p,e,physics){
    const r=physics.release, target=r.first||r;
    const dx=target.x-d.x,dy=target.y-d.y,l=Math.hypot(dx,dy);
    if(l<EPS){
      if(r.first){r.first=null;return;}
      return finishRelease(d,physics);
    }
    const step=Math.min(2.65,l),sx=dx/l*step,sy=dy/l*step;
    const x=d.x+sx,y=d.y+sy,blockers=[p,e].filter(o=>overlapping({x,y},o));
    if(!blockers.length){d.x=x;d.y=y;}
    else{
      // A paddle inside the diagonal can occupy every legal direction
      // at a true corner. Yield its position along the exit trajectory,
      // never snapping the puck through it or injecting a powerful shot.
      for(const o of blockers){
        o.x=clamp(o.x+sx,25,315);o.y=clamp(o.y+sy,o===e?25:271,o===e?219:465);
      }
    }
    d.vx=0;d.vy=0;r.t++;
    if(r.t>=110)finishRelease(d,physics);
  }
  function finishRelease(d,physics){
    physics.release=null;
    const dx=170-d.x,dy=245-d.y,l=Math.hypot(dx,dy)||1;
    d.vx=dx/l*3;d.vy=dy/l*3;
  }
  function startRecovery(d,physics){
    if(!slowAtRail(d)){physics.stuck=0;return;}
    if(++physics.stuck<45)return;
    const edgeX=d.x<43||d.x>297,edgeY=d.y<43||d.y>447;
    const x=edgeX?clamp(d.x,67,273):d.x,y=clamp(d.y,68,422);
    physics.release={x,y,t:0,first:edgeX&&edgeY?{x:d.x,y}:null};
    physics.stuck=0;
  }
  function tick(d,p,e,vp,ve,physics,onHit){
    const x=p.x,y=p.y,ex=e.x,ey=e.y;
    const dp={x:vp.x/SUB,y:vp.y/SUB,strikeSpeed:vp.strikeSpeed};
    const de={x:ve.x/SUB,y:ve.y/SUB,strikeSpeed:ve.strikeSpeed};
    const contacts=physics.contacts||=[false,false];
    if(physics.release){
      contacts[0]=contacts[1]=false;
      releaseStep(d,p,e,physics);
      for(let j=0;j<SUB;j++){
        for(const [o,v] of [[p,dp],[e,de]]){
          const x=o.x,y=o.y;o.x+=v.x;o.y+=v.y;
          const oldGap=dist2(x-d.x,y-d.y),newGap=dist2(o.x-d.x,o.y-d.y);
          // Keep the protected player from pinning the puck again while
          // leaving them free to back away or move parallel to the rail.
          const crosses=Number.isFinite(v.strikeSpeed)&&contact(d.x-x,d.y-y,-v.x,-v.y)!==null;
          if(crosses||overlapping(d,o)||(newGap<(R+5.3)**2&&newGap<oldGap)){o.x=x;o.y=y;}
        }
      }
    }else{
      for(let j=0;j<SUB;j++){
        const g=substep(d,p,e,dp,de,onHit,contacts);
        if(g)return g;
      }
      d.vx*=.991;d.vy*=.991;
      if(Math.hypot(d.vx,d.vy)<.12){d.vx=0;d.vy=0;}
      startRecovery(d,physics);
    }
    p.vx=p.x-x;p.vy=p.y-y;e.vx=e.x-ex;e.vy=e.y-ey;
    return 0;
  }
  // Presentation only: keep the shown disk out of rendered paddles. If
  // extrapolation lands inside one, favor the side of the last valid frame.
  function displayedDisk(candidate,p,e,anchor){
    if(!overlapping(candidate,p)&&!overlapping(candidate,e))return candidate;
    const legal=(x,y)=>{const probe={x,y,vx:0,vy:0};walls(probe);return Math.abs(probe.x-x)<EPS&&Math.abs(probe.y-y)<EPS&&!overlapping(probe,p)&&!overlapping(probe,e);};
    let best=null,cost=Infinity;
    for(const o of [p,e]){
      const a=Math.atan2(anchor.y-o.y,anchor.x-o.x);
      for(let i=0;i<64;i++){
        const k=i===0?0:(i%2?1:-1)*Math.ceil(i/2),rad=a+k*Math.PI/32;
        const x=o.x+Math.cos(rad)*SEP,y=o.y+Math.sin(rad)*SEP;
        if(!legal(x,y))continue;
        const c=dist2(x-candidate.x,y-candidate.y)+.4*dist2(x-anchor.x,y-anchor.y);
        if(c<cost){best={...candidate,x,y};cost=c;}
      }
    }
    return best||candidate;
  }
  function displayCrosses(from,to,p,e){
    return [p,e].some(o=>{
      const dx=to.x-from.x,dy=to.y-from.y;
      return !overlapping(from,o)&&contact(from.x-o.x,from.y-o.y,dx,dy)!==null;
    });
  }
  globalThis.AirRivalsPhysics=Object.freeze({substep,tick,displayedDisk,displayCrosses});
})();
