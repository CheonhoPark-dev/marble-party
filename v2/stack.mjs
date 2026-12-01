const size=60, cols=14, height=440
const shapes=[[[0,0],[1,0],[1,1]],[[0,0],[0,1]],[[0,0],[1,0],[2,0]],[[0,0],[1,0],[0,1],[1,1]],[[0,0],[1,0],[2,0],[1,1]]]
const clamp=(v,lo,hi)=>Math.max(lo,Math.min(hi,v))
export function initStack(){return {cells:[],top:Array(cols).fill(height),next:.55,piece:null,count:0}}
function plan(s,g,time){
 const shape=shapes[s.count%shapes.length],span=1+Math.max(...shape.map(([x])=>x))
 const choices=Array.from({length:cols-span+1},(_,i)=>i).map(col=>({col,y:Math.min(...shape.map(([x,y])=>s.top[col+x]-(y+1)*size))})).filter(p=>p.y>=70)
 if(!choices.length){s.next=Infinity;return}
 // Prefer flatter areas; keep occasional towers and cavities rather than a uniform floor.
 choices.sort((a,b)=>b.y-a.y)
 const {col,y}=choices[Math.floor(g.random()*Math.min(choices.length,6))]
 s.piece={id:++s.count,shade:s.count%5,x:col*size,y:-2*size,land:y,shape,at:time+Math.max(.62,.88-time*.007),falling:false}
}
const boxes=(p,y)=>p.shape.map(([x,j])=>({x:p.x+x*size,y:y+j*size,size,shade:p.shade}))
function overlaps(b,box){return Math.hypot(b.x-clamp(b.x,box.x,box.x+size),b.y-clamp(b.y,box.y,box.y+size))<b.r}
function bounce(b,box){
 const {x,y}=box, dx=b.x-clamp(b.x,x,x+size),dy=b.y-clamp(b.y,y,y+size),d=Math.hypot(dx,dy)
 if(d>=b.r)return 0
 let nx,ny,depth
 if(d>0){nx=dx/d;ny=dy/d;depth=b.r-d}
 else {const side=[[b.x-x,-1,0],[x+size-b.x,1,0],[b.y-y,0,-1],[y+size-b.y,0,1]].reduce((a,z)=>z[0]<a[0]?z:a);nx=side[1];ny=side[2];depth=side[0]+b.r}
 b.x+=nx*(depth+.01);b.y+=ny*(depth+.01)
 const v=b.vx*nx+b.vy*ny
 if(v>=0)return 0
 b.vx-=2*v*nx;b.vy-=2*v*ny;return -v
}
export function stepStack(g,dt,{walls,contacts,event}){
 const s=g.stack,n=Math.max(1,Math.ceil(dt*150)),h=dt/n
 for(let i=1;i<=n;i++){
  const time=g.time-dt+i*h
  if(!s.piece&&time>=s.next)plan(s,g,time)
  const p=s.piece
  if(p&&time>=p.at){p.falling=true;p.y=Math.min(p.land,p.y+(380+Math.min(225,time*6))*h)}
  const falling=p?.falling?boxes(p,p.y):[]
  for(const b of g.balls){
   if(!b.alive)continue
   b.x+=b.vx*h;b.y+=b.vy*h;walls(g,b)
   if(falling.some(box=>overlaps(b,box))){b.alive=false;b.out=Math.round(time*1000);event(g,'stack-out',b,1,'stack');continue}
   let hit=0;for(const box of s.cells)hit=Math.max(hit,bounce(b,box))
   walls(g,b);if(hit>0)event(g,'hit',b,hit/250)
  }
  contacts(g)
  for(const b of g.balls)if(b.alive){for(const box of s.cells)bounce(b,box);walls(g,b)}
  if(p?.falling&&p.y===p.land){
   for(const cell of falling){s.cells.push(cell);const col=cell.x/size;s.top[col]=Math.min(s.top[col],cell.y)}
   event(g,'stack-land',{x:p.x+size,y:Math.max(...falling.map(b=>b.y))+size},1,'stack')
   s.piece=null;s.next=time+Math.max(.10,.32-time*.008)
  }
  if(g.balls.filter(b=>b.alive).length<=1){g.done=true;break}
 }
 g.done ||= g.time>=g.duration
}
export function stackFrame(g){
 const {cells,piece:p,count}=g.stack
 return {cells,falling:p?.falling?{id:p.id,cells:boxes(p,p.y)}:null,
  warning:p&&!p.falling?{id:p.id,remaining:Math.max(0,p.at-g.time),cells:boxes(p,p.land)}:null,count}
}
