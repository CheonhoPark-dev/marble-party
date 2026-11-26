import test from 'node:test'
import assert from 'node:assert/strict'
import {createRound,step,ranking,frame,moveSeat,MODES} from '../engine.mjs'
function seeded(n){return ()=>{n=(1664525*n+1013904223)>>>0;return n/2**32}}
const seats=Array.from({length:12},(_,id)=>({id:String(id),slot:id,x:id%7,y:Math.floor(id/7)+1}))
test('placement is authoritative at occupied cells, boundaries, and invalid keys',()=>{
  const a={x:0,y:0},b={x:1,y:0},all=[a,b]
  for(const key of ['ArrowLeft','ArrowUp','ArrowRight','toString'])assert.ok(moveSeat(all,a,key))
  assert.deepEqual(a,{x:0,y:0});assert.equal(moveSeat(all,a,'ArrowDown'),null);assert.equal(a.y,1)
})
for(const mode of MODES)test(`${mode} runs bounded 2 and 12 marble rounds with finite, sorted results`,()=>{
  for(const n of [2,12]){
    const g=createRound(mode,seats.slice(0,n),{random:seeded(12)})
    let frames=0,hits=0,items=0,outs=0,last=frame(g)
    while(!g.done&&frames++<1800){step(g,1/30);for(const e of g.events){if(e.type==='hit')hits++;if(e.type==='item')items++;if(e.type==='out')outs++}g.events.length=0}
    const f=frame(g);assert.ok(g.done);assert.ok(hits);assert.ok(g.time<=g.duration+.001);assert.equal(f.ranking.length,n)
    assert.ok(f.ranking.every((r,i)=>i===0||r.value<=f.ranking[i-1].value));assert.equal(f.ranking[0].rank,1)
    assert.ok(f.balls.every(b=>Number.isFinite(b.x+b.y)));assert.notDeepEqual(last.balls,f.balls)
    if(mode==='territory'){assert.ok(items);for(const b of g.balls)assert.equal(b.score,g.tiles.filter(t=>t===b.slot).length)}
    if(mode==='race')assert.ok(g.balls.some(b=>b.finish!==null))
    if(mode==='survival')assert.ok(outs)
  }
})
test('territory starts with congruent solid rectangles and each marble inside its own',()=>{
  for(let n=2;n<=12;n++){
    const f=frame(createRound('territory',seats.slice(0,n),{random:seeded(12)}))
    const {cols,rows}=f.tileGrid
    const shapes=f.balls.map(b=>{
      const cells=f.tiles.flatMap((slot,i)=>slot===b.slot?[i]:[])
      const xs=cells.map(i=>i%cols),ys=cells.map(i=>Math.floor(i/cols))
      const left=Math.min(...xs),right=Math.max(...xs),top=Math.min(...ys),bottom=Math.max(...ys)
      assert.equal(cells.length,(right-left+1)*(bottom-top+1))
      assert.equal(f.tiles[Math.floor(b.y/440*rows)*cols+Math.floor(b.x/840*cols)],b.slot)
      return [right-left+1,bottom-top+1,cells.length]
    })
    assert.ok(shapes.every(x=>x.join()===shapes[0].join()))
    assert.equal(shapes[0][2]*n,cols*rows)
    assert.ok(f.ranking.every(r=>r.rank===1&&r.fraction===1/n))
  }
})
test('foreign tile faces bounce and capture; friendly tiles pass silently',()=>{
  for (const axis of ['x','y']) for (const sign of [-1,1]) for (const radius of [11,19]) {
    const g=createRound('territory',seats.slice(0,2));g.nextItem=Infinity
    const [a,b]=g.balls, index=6*30+10, edge=(axis==='x'? (sign>0?280:308):(sign>0?165:192.5))
    const cross=axis==='x'?'y':'x'
    g.tiles.fill(a.slot);g.tiles[index]=b.slot;a.score=g.tiles.length-1;b.score=1
    Object.assign(b,{x:700,y:360,vx:0,vy:0})
    Object.assign(a,{vx:0,vy:0,big:radius===19?1:0,[cross]:axis==='x'?178:294,[axis]:edge-sign*(radius+2),['v'+axis]:sign*140})
    step(g,1/30)
    assert.equal(Math.sign(a['v'+axis]),-sign)
    assert.ok((a[axis]-edge)*sign<=-radius)
    assert.equal(g.tiles[index],a.slot);assert.equal(b.score,0);assert.equal(a.score,g.tiles.length)
    assert.equal(g.events.filter(e=>e.type==='hit').length,1)
    a['v'+axis]=sign*140;g.events.length=0
    for(let i=0;i<12;i++)step(g,1/30)
    assert.ok((a[axis]-edge)*sign>0);assert.equal(g.events.length,0)
  }
})
test('all territory pickups change server simulation',()=>{
  const g=createRound('territory',seats.slice(0,2)),b=g.balls[0];g.nextItem=Infinity
  for(const kind of ['boost','big','capture']){g.items.push({kind,x:b.x,y:b.y});step(g,1/30);assert.equal(b.effect,kind);assert.equal(g.events.at(-1).kind,kind)}
  assert.ok(b.r>11&&b.boost>g.time);assert.ok(b.score>=20)
})
test('shared ranks for equal territory, finish millisecond, unfinished distance and survival tick',()=>{
  for(const mode of MODES){const g=createRound(mode,seats.slice(0,3));for(const b of g.balls)b.score=100
    if(mode==='race'){g.balls[0].finish=g.balls[1].finish=1800;assert.deepEqual(ranking(g).map(r=>r.rank),[1,1,3]);g.balls.forEach(b=>b.finish=null)}
    if(mode==='survival'){assert.deepEqual(ranking(g).map(r=>r.rank),[1,1,1]);for(const b of g.balls){b.alive=false;b.out=1234}}
    assert.deepEqual(ranking(g).map(r=>r.rank),[1,1,1])}
})

test('territory has a short round and marbles cross open space faster',()=>{
  const g=createRound('territory',seats.slice(0,2),{random:()=>0});g.nextItem=Infinity
  const b=g.balls[0],x=b.x,y=b.y;step(g,1/30)
  assert.equal(g.duration,28);assert.ok(Math.hypot(b.x-x,b.y-y)>7)
})

test('powerups swing the actual score while a normal bounce still claims one tile',()=>{
  for(const [power,min] of [[null,1],['boost',3],['big',6],['capture',10]]){
    const g=createRound('territory',seats.slice(0,2),{random:()=>0});g.nextItem=Infinity
    const [a,b]=g.balls;a.x=394;a.y=220;a.vx=220;a.vy=0;b.vx=b.vy=0
    if(power)g.items.push({kind:power,x:a.x,y:a.y})
    const score=a.score;for(let i=0;i<4;i++)step(g,1/30)
    assert.ok(a.score-score>=min,`${power}: gained ${a.score-score}`)
    if(!power)assert.equal(a.score-score,1)
    assert.equal(a.score+b.score,g.tiles.length)
  }
})

test('shrinking rings shatter in order without resetting the marble',()=>{
  const g=createRound('ring',[{...seats[0],x:3,y:2},{...seats[1],x:3,y:3}],{random:()=>0});const [b]=g.balls
  const initial=frame(g).rings;assert.equal(initial.length,16)
  step(g,1/60);assert.ok(frame(g).rings.every((r,i)=>r.r<initial[i].r))
  const aim=offset=>{const {x,y,r,angle}=frame(g).rings[0];const a=angle+offset;Object.assign(b,{x:x+(r-b.r-1)*Math.cos(a),y:y+(r-b.r-1)*Math.sin(a),vx:300*Math.cos(a),vy:300*Math.sin(a)})}
  aim(Math.PI);step(g,1/60);assert.equal(b.score,0);assert.equal(frame(g).rings.length,16)
  for(let i=1;i<=16;i++){
    const layer=frame(g).rings[0];aim(0);step(g,1/60)
    assert.equal(b.score,i);assert.equal(frame(g).rings.length,16-i);assert.equal(g.done,false);assert.equal(g.events.at(-1).combo,i)
    assert.equal(g.events.at(-1).ring.id,layer.id);assert.ok(Math.hypot(b.x-layer.x,b.y-layer.y)>layer.r-b.r-1)
  }
})


test('new concentric rings arrive from outside the board and become smaller',()=>{
  const g=createRound('ring',seats.slice(0,3),{random:seeded(24)});
  const initial=frame(g);assert.equal(initial.rings.length,16);assert.equal(initial.incomingRings,8)
  while(g.time<1.2)step(g,1/60)
  const entering=frame(g).rings.find(r=>r.id===16);assert.ok(entering.r>Math.hypot(420,220));assert.equal(frame(g).incomingRings,7)
  while(g.time<5.3)step(g,1/60)
  const later=frame(g).rings.find(r=>r.id===16);assert.ok(later.r<220)
  const {rings}=frame(g);assert.ok(rings.every((r,i)=>!i||r.r>rings[i-1].r))
})


test('ring motion slows while the outer stack contracts well inside the arena',()=>{
  const g=createRound('ring',seats.slice(0,3),{random:seeded(12)});
  assert.ok(g.balls.every(b=>Math.hypot(b.vx,b.vy)<=220))
  const a=frame(g).rings.at(-1).angle;step(g,1/60)
  assert.ok(Math.abs(frame(g).rings.at(-1).angle-a)<.03)
  g.time=20;const before=frame(g).rings.at(-1);g.time=24;const end=frame(g).rings.at(-1)
  assert.ok(end.r<130&&end.r<before.r);assert.ok(end.half>before.half)
})


test('duel only scores weapon contact, protects briefly, and ends at knockout',()=>{
  const g=createRound('duel',seats.slice(0,2),{random:()=>0});const [a,b]=g.balls;g.weapons=[];a.weapon='dagger'
  const aim=()=>{Object.assign(a,{x:400,y:220,vx:0,vy:0,blade:0});Object.assign(b,{x:440,y:220,vx:0,vy:0,blade:0})}
  aim();b.y=310;step(g,1/30);assert.equal(b.hp,5)
  aim();step(g,1/30);assert.equal(b.hp,4);assert.equal(a.hp,5)
  aim();step(g,1/30);assert.equal(b.hp,4)
  for(let i=3;i>=0;i--){g.time+=.6;aim();step(g,1/30);assert.equal(b.hp,i)}
  assert.equal(b.alive,false);assert.equal(g.done,true);assert.equal(ranking(g)[0].id,a.id)
})


test('duel pickups equip bigger toys and the swung weapon breaks arena blocks',()=>{
 const g=createRound('duel',seats.slice(0,2),{random:()=>0});const [a,b]=g.balls
 const f=frame(g);assert.ok(f.blocks.length);assert.deepEqual(f.weapons,[]);assert.equal(f.balls[0].weapon,null)
 const crate=g.blocks[0];const y=crate.y+crate.h/2
 Object.assign(a,{x:crate.x-35,y,vx:0,vy:0,blade:0});Object.assign(b,{x:800,y:400,vx:0,vy:0});g.weapons=[{id:99,type:'hammer',x:a.x,y,at:0}]
 const hp=crate.hp;step(g,1/30);assert.equal(frame(g).balls[0].weapon,'hammer');assert.ok(crate.hp<hp);assert.ok(g.events.some(e=>e.type==='equip'&&e.id===a.id))
})


test('duel opens unarmed and travels straight until a wall reflects it',()=>{
 const g=createRound('duel',seats.slice(0,2),{random:()=>0});const [a,b]=g.balls
 assert.deepEqual(frame(g).weapons,[]);assert.ok(frame(g).balls.every(p=>p.weapon===null))
 Object.assign(a,{x:130,y:70,vx:-180,vy:85});Object.assign(b,{x:660,y:350,vx:-90,vy:-65})
 step(g,1/30);assert.equal(a.x,124);assert.ok(Math.abs(a.y-(70+85/30))<1e-9);assert.equal(a.vx,-180);assert.equal(a.vy,85)
 Object.assign(a,{x:a.r+1,y:80,vx:-180,vy:85});step(g,1/30);assert.equal(a.vx,180);assert.equal(a.vy,85)
 Object.assign(a,{x:375-a.r,y:100,vx:220,vy:12});step(g,1/30);assert.equal(a.vx,-220);assert.equal(a.vy,12)
 g.time=1.18;step(g,1/30);assert.ok(frame(g).weapons.length>0);assert.equal(a.weapon,null)
 g.time=12;step(g,1/30);const m=frame(g).margin;assert.ok(m>0)
 g.time=22;step(g,1/30);assert.ok(frame(g).margin>m);assert.ok(g.balls.every(p=>p.x>=g.margin+p.r&&p.y>=g.margin+p.r))
})
