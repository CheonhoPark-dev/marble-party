// The same shapes drive the map render and the elastic collision boundary.
const room={x:24,y:19,w:244,h:144}, arena={x:24,y:205,w:792,h:212}
const floor=[room,{x:268,y:62,w:548,h:51},{x:728,y:113,w:88,h:92},arena]
for(let i=0;i<5;i++)floor.push({x:296+i*82,y:40,w:36,h:22},{x:330+i*80,y:113,w:37,h:25})
const speed=320, cooldown=.30, hammerCharge=.70, epsilon=.015
export const DUEL_WEAPONS=Object.freeze(['dagger','hammer','lance','boomerang'])
const lanceReach=46, flightSpeed=580, returnSpeed=650
const clamp=(x,a,b)=>Math.max(a,Math.min(x,b))
const xs=[...new Set(floor.flatMap(r=>[r.x,r.x+r.w]))].sort((a,b)=>a-b), ys=[...new Set(floor.flatMap(r=>[r.y,r.y+r.h]))].sort((a,b)=>a-b)
const inside=(x,y)=>floor.some(r=>x>r.x&&x<r.x+r.w&&y>r.y&&y<r.y+r.h)
const walls=[]
for(const x of xs)for(let j=1;j<ys.length;j++){
 const a=ys[j-1],b=ys[j],y=(a+b)/2,l=inside(x-.01,y),r=inside(x+.01,y)
 if(l!==r)walls.push([x,a,x,b,r?1:-1,0])
}
for(const y of ys)for(let i=1;i<xs.length;i++){
 const a=xs[i-1],b=xs[i],x=(a+b)/2,u=inside(x,y-.01),d=inside(x,y+.01)
 if(u!==d)walls.push([a,y,b,y,0,d?1:-1])
}
// Merge adjacent collinear segments so subdivision seams never act as corners.
for(let i=0;i<walls.length;i++)for(let j=i+1;j<walls.length;j++){
 const a=walls[i],b=walls[j]
 if(a[2]===b[0]&&a[3]===b[1]&&a[4]===b[4]&&a[5]===b[5]){a[2]=b[2];a[3]=b[3];walls.splice(j--,1)}
}
const layout={floor,walls,room,arena}
export function initDuel(g,seats,weapon){
 const hp=Math.round(6+61*((seats.length-2)/10)**1.55)
 g.duel={weapon:DUEL_WEAPONS.includes(weapon)?weapon:'dagger',flight:null,gate:{x:728,y:147,w:88,h:34,hp,max:hp},knife:{x:445,y:320,vx:0,vy:0,toss:0},holder:null,blocked:null,ready:0,closingAt:null,bounds:null}
 g.balls.forEach((b,i)=>{
  const s=seats[i],angle=(g.random()-.5)*1.6
  Object.assign(b,{x:48+s.x*31,y:39+s.y*25,r:10,vx:speed*Math.cos(angle),vy:speed*Math.sin(angle),weapon:null,chargedUntil:0,blade:0,inArena:false})
 })
}
function wall(b,[x,y,x2,y2,ix,iy]){
 const dx=b.x-clamp(b.x,x,x2),dy=b.y-clamp(b.y,y,y2),d=Math.hypot(dx,dy)
 if(d>=b.r)return 0
 const dot=dx*ix+dy*iy, n=dot>=0&&d>.00001
 const nx=n?dx/d:ix,ny=n?dy/d:iy,sh=(n?b.r-d:b.r-dot)+epsilon
 b.x+=nx*sh;b.y+=ny*sh
 const v=b.vx*nx+b.vy*ny
 if(v>=0)return 0
 b.vx-=2*v*nx;b.vy-=2*v*ny
 return -v
}
function elastic(a,b,nx,ny){
 const av=a.vx*nx+a.vy*ny,bv=b.vx*nx+b.vy*ny
 for(const [p,delta] of [[a,bv-av],[b,av-bv]]){
  const vx=p.vx+delta*nx,vy=p.vy+delta*ny,len=Math.hypot(vx,vy)
  // Arcade equal-speed balls: exchange the normal impulse, then restore speed.
  if(len>.001){p.vx=vx*speed/len;p.vy=vy*speed/len}
  else {p.vx=(p===a?1:-1)*nx*speed;p.vy=(p===a?1:-1)*ny*speed}
 }
 return bv-av
}
export function stepDuel(g,dt,emit){
 const d=g.duel,gate=d.gate,active=g.balls.filter(b=>b.alive)
 if(active.every(b=>b.inArena))d.closingAt??=g.time+5
 if(d.closingAt!==null&&g.time>d.closingAt){
  const t=g.time-d.closingAt, x=Math.min(335,t*20),y=Math.min(68,t*5)
  d.bounds={x:arena.x+x,y:arena.y+y,w:arena.w-2*x,h:arena.h-2*y}
 }
 const count=Math.max(1,Math.ceil(dt*160)),h=dt/count
 const log=(type,b,impact,extra={})=>{emit(g,type,b,impact,'duel');Object.assign(g.events.at(-1),extra)}
 for(let sub=0;sub<count;sub++){
  const time=g.time-dt+(sub+1)*h
  const knockout=(attacker,victim,dx,dy)=>{
   const weapon=attacker.weapon
   victim.alive=false;victim.out=time;attacker.score++;attacker.weapon=null;attacker.chargedUntil=0
   d.flight=null;d.holder=null;d.blocked=attacker.id;d.ready=time+cooldown
   d.knife={x:victim.x,y:victim.y,vx:dx*170,vy:dy*170,toss:.16}
   log('ko',victim,1,{attacker:attacker.id,slot:attacker.slot,weapon})
   if(active.filter(p=>p.alive).length===1){log('winner',attacker,1,{slot:attacker.slot,weapon});g.done=true}
  }
  const keepInside=b=>{
   let impact=0
   for(const s of walls)impact=Math.max(impact,wall(b,s))
   if(b.inArena){
    const {x,y,w,h}=d.bounds??arena
    if(b.x<x+b.r){b.x=x+b.r+epsilon;impact=Math.max(impact,-b.vx);b.vx=Math.abs(b.vx)}
    if(b.x>x+w-b.r){b.x=x+w-b.r-epsilon;impact=Math.max(impact,b.vx);b.vx=-Math.abs(b.vx)}
    if(b.y<y+b.r){b.y=y+b.r+epsilon;impact=Math.max(impact,-b.vy);b.vy=Math.abs(b.vy)}
    if(b.y>y+h-b.r){b.y=y+h-b.r-epsilon;impact=Math.max(impact,b.vy);b.vy=-Math.abs(b.vy)}
   }else if(b.chute&&b.y<123+b.r){
    b.y=123+b.r+epsilon;b.vy=Math.abs(b.vy)
   }else if(b.checkpoint&&b.x<b.checkpoint+b.r){
    b.x=b.checkpoint+b.r+epsilon;b.vx=Math.abs(b.vx)
   }
   if(impact>0&&b.weapon==='hammer'){
    if(b.chargedUntil<=time)log('charge',b,1,{weapon:'hammer',slot:b.slot})
    b.chargedUntil=time+hammerCharge
   }
   if(impact>0&&b.weapon==='boomerang'&&!d.flight){
    const a=Math.hypot(b.vx,b.vy)
    d.flight={x:b.x,y:b.y,dx:b.vx/a,dy:b.vy/a,turnAt:time+.28,returning:false}
    log('launch',b,1,{weapon:d.weapon,slot:b.slot})
   }
   return impact
  }
  if(d.knife&&d.bounds){const {x,y,w,h}=d.bounds;d.knife.x=clamp(d.knife.x,x+12,x+w-12);d.knife.y=clamp(d.knife.y,y+12,y+h-12)}
  if(d.knife?.toss>0){
   const k=d.knife, travel=Math.min(h,k.toss);k.toss-=travel
   k.x+=k.vx*travel;k.y+=k.vy*travel
   if(k.x<arena.x+13||k.x>arena.x+arena.w-13){k.x=clamp(k.x,arena.x+13,arena.x+arena.w-13);k.vx*=-1}
   if(k.y<arena.y+13||k.y>arena.y+arena.h-13){k.y=clamp(k.y,arena.y+13,arena.y+arena.h-13);k.vy*=-1}
  }
  for(const b of active){
   if(!b.alive)continue
   b.x+=b.vx*h;b.y+=b.vy*h
   const impact=keepInside(b)
   if(impact>100)emit(g,'hit',b,impact/speed)
   if(gate.hp&&b.x>=gate.x-b.r&&b.x<=gate.x+gate.w+b.r&&b.y>=gate.y-b.r&&b.y<gate.y+gate.h&&b.vy>0){
    gate.hp--
    log(gate.hp?'gate-hit':'gate-break',b,1,{x:b.x,y:gate.y,hp:gate.hp})
    if(gate.hp){b.y=gate.y-b.r-epsilon;b.vy=-b.vy}
   }
   for(const x of [268,368,484,618,728])if(b.x>=x+b.r)b.checkpoint=Math.max(x,b.checkpoint??0)
   if(b.x>=738&&b.y>=123+b.r)b.chute=true
   if(b.y>=arena.y+b.r)b.inArena=true
   if(b.weapon==='lance')b.blade=Math.atan2(b.vy,b.vx)
   else if(b.weapon)b.blade=(b.blade+6*h)%(2*Math.PI)
  }
  const owner=active.find(b=>b.id===d.holder&&b.alive)
  if(owner?.weapon==='lance'){
   const dx=Math.cos(owner.blade),dy=Math.sin(owner.blade)
   const {x,y,w,h:height}=d.bounds??arena
   const tipX=clamp(owner.x+dx*lanceReach,x,x+w),tipY=clamp(owner.y+dy*lanceReach,y,y+height)
   const tx=tipX-owner.x,ty=tipY-owner.y,reach=tx*dx+ty*dy
   const targets=[]
   for(const b of active){
    if(b===owner||!b.alive||!b.inArena)continue
    const rx=b.x-owner.x,ry=b.y-owner.y,ahead=rx*dx+ry*dy,side=Math.abs(rx*dy-ry*dx)
    if(ahead>=owner.r+b.r*.55&&ahead<=reach+b.r&&side<=b.r+2)targets.push({b,ahead})
   }
   const victim=targets.sort((a,b)=>a.ahead-b.ahead||a.b.slot-b.b.slot)[0]?.b
   if(victim)knockout(owner,victim,dx,dy)
  }
  if(d.flight&&owner){
   const f=d.flight,{x,y,w,h:height}=d.bounds??arena
   if(time>=f.turnAt)f.returning=true
   if(f.returning){
    const dx=owner.x-f.x,dy=owner.y-f.y,l=Math.hypot(dx,dy)
    if(l>0){f.dx=dx/l;f.dy=dy/l}
   }
   const ox=f.x,oy=f.y,a=f.returning?returnSpeed:flightSpeed
   f.x=clamp(f.x+f.dx*a*h,x+5,x+w-5);f.y=clamp(f.y+f.dy*a*h,y+5,y+height-5)
   if(!f.returning&&(f.x===x+5||f.x===x+w-5||f.y===y+5||f.y===y+height-5))f.turnAt=time
   const victims=active.filter(b=>b!==owner&&b.alive&&b.inArena&&Math.hypot(b.x-f.x,b.y-f.y)<=b.r+8)
   victims.sort((a,b)=>Math.hypot(a.x-ox,a.y-oy)-Math.hypot(b.x-ox,b.y-oy)||a.slot-b.slot)
   if(victims.length)knockout(owner,victims[0],f.dx,f.dy)
   else if(f.returning&&Math.hypot(owner.x-f.x,owner.y-f.y)<=owner.r+7){d.flight=null;log('catch',owner,1,{weapon:d.weapon,slot:owner.slot})}
  }
  if(g.done)return
  // A pickup only takes effect after this substep's collisions. A holder can KO only once.
  const canKO=b=>b.weapon==='dagger'||b.weapon==='hammer'&&b.chargedUntil>time
  for(let i=0;i<active.length;i++)for(let j=i+1;j<active.length;j++){
   const a=active[i],b=active[j]
   if(!a.alive||!b.alive)continue
   const dx=a.x-b.x,dy=a.y-b.y,dist=Math.hypot(dx,dy),over=a.r+b.r-dist
   if(over<0)continue
   const nx=dist?dx/dist:1,ny=dist?dy/dist:0,approach=(b.vx-a.vx)*nx+(b.vy-a.vy)*ny
   if(approach>0&&(a.inArena&&b.inArena)&&(canKO(a)||canKO(b))){
    const attacker=a.weapon?a:b, victim=a.weapon?b:a, sign=attacker===a?-1:1
    knockout(attacker,victim,nx*sign,ny*sign)
    if(g.done)return
    continue
   }
   const shift=over/2+epsilon
   a.x+=nx*shift;a.y+=ny*shift;b.x-=nx*shift;b.y-=ny*shift
   if(approach>0){elastic(a,b,nx,ny);if(approach>120)emit(g,'hit',a,approach/(speed*2))}
  }
  for(const b of active)if(b.alive)keepInside(b)
  if(d.knife&&!gate.hp){
   const {x,y}=d.knife
   const eligible=active.filter(b=>b.alive&&b.inArena&&(b.id!==d.blocked||time>=d.ready)).map(b=>({b,dist:Math.hypot(b.x-x,b.y-y)})).filter(p=>p.dist<=p.b.r+10).sort((a,b)=>a.dist-b.dist||a.b.slot-b.b.slot)
   if(eligible.length){const b=eligible[0].b;b.weapon=d.weapon;b.chargedUntil=0;b.blade=Math.atan2(b.vy,b.vx);d.knife=null;d.holder=b.id;log('equip',b,1,{weapon:d.weapon})}
  }
 }
}
export function duelFrame(g){
 const {gate,knife,holder,bounds,weapon,flight}=g.duel
 return {...layout,weapon,gate:{...gate},knife:knife&&{x:knife.x,y:knife.y},holder,bounds,flight:flight&&{x:flight.x,y:flight.y,returning:flight.returning}}
}
