import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {runInNewContext} from 'node:vm'

const source=readFileSync(new URL('../public/board.js',import.meta.url),'utf8').replaceAll('export ','')

test('filled upright eyes shift inside the ring as the marble changes direction',()=>{
  let now=0,draw
  const eyes=[],text=[]
  const ctx=new Proxy({ellipse:(x,y,rx,ry,angle)=>eyes.push({x,y,rx,ry,angle}),fillText:(str,x,y)=>text.push({str,x,y}),createRadialGradient:()=>({addColorStop(){}}),createLinearGradient:()=>({addColorStop(){}})},{get:(o,k)=>k==='measureText'?undefined:o[k]??(()=>{})})
  const arena=runInNewContext(`${source}\narena`,{matchMedia:()=>({matches:true}),window:{devicePixelRatio:1},ResizeObserver:class{observe(){}},requestAnimationFrame:fn=>{draw=fn;return 1},performance:{now:()=>now}})
  const board=arena({offsetWidth:840,clientWidth:840,getContext:()=>ctx})
  board.state({round:1,phase:'running',mode:'race'})
  function render(x,y){
    now+=100
    board.frame({time:now/100,balls:[{id:'a',x,y,r:11,slot:0,alive:true}],events:[],pegs:[]})
    eyes.length=text.length=0;draw(now+100)
    assert.equal(eyes.length,2)
    for(const e of eyes){assert.ok(e.ry>e.rx);assert.equal(e.angle,0);assert.ok(Math.hypot(e.x-x,e.y-y)+e.ry<11)}
    return {x:(eyes[0].x+eyes[1].x)/2-x,y:(eyes[0].y+eyes[1].y)/2-y}
  }
  assert.ok(Math.abs(render(100,100).x)<.1)
  assert.equal(text.length,0)
  board.state({round:1,phase:'running',mode:'race',players:[{id:'a',slot:0,name:'가나다라마바사'}]})
  board.cheer({id:'a',targetId:'a',emoji:'🔥'})
  assert.ok(render(110,100).x>2,'eyes should look right')
  assert.deepEqual(text.map(t=>t.str),['가나다라마…','🔥'])
  assert.equal(text[0].y,123)
  assert.ok(render(100,100).x< -2,'eyes should look left after bouncing')
  assert.ok(render(100,90).y< -2,'eyes should look up')
  assert.ok(render(100,100).y>2,'eyes should look down')
})

for(const reduced of [false,true])test(`nicknames stay on screen and cheers follow the target until expiry (reduced: ${reduced})`,()=>{
  let now=0,draw
  const text=[],gradient=()=>({addColorStop(){}})
  const ctx=new Proxy({createRadialGradient:gradient,createLinearGradient:gradient,measureText:()=>({width:80}),
    fillText(str,x,y){text.push({str,x,y,font:this.font,alpha:this.globalAlpha})}
  },{get:(o,k)=>o[k]??(()=>{})})
  const arena=runInNewContext(`${source}\narena`,{matchMedia:()=>({matches:reduced}),window:{devicePixelRatio:1},ResizeObserver:class{observe(){}},requestAnimationFrame:fn=>{draw=fn;return 1},performance:{now:()=>now}})
  const board=arena({offsetWidth:840,clientWidth:840,getContext:()=>ctx})
  const players=[{id:'a',slot:0,name:'👨‍👩‍👧‍👦가나다라마바',x:0,y:0},
    {id:'b',slot:1,name:'로즈',x:2,y:2},{id:'c',slot:2,name:'하늘'}]
  const frame=(x,y,alive=true)=>({time:now/1000,balls:[{id:'a',slot:0,x,y,r:11,alive}],events:[],pegs:[]})
  const render=time=>{text.length=0;now=time;draw(now);return text.filter(t=>t.str==='🔥')}
  board.state({round:1,phase:'countdown',mode:'race',players,layout:frame(835,430)})
  board.cheer({targetId:'a',emoji:'👏'})
  for(let i=0;i<12;i++)board.cheer({targetId:'a',emoji:'🔥'})
  assert.equal(render(0).length,12)
  assert.ok(!text.some(t=>t.str==='👏'))
  const name=text.find(t=>t.str==='👨‍👩‍👧‍👦가나다라…')
  assert.ok(name.x+40<=840)
  assert.equal(name.y,407)

  board.state({round:1,phase:'running',mode:'race',players})
  board.frame(frame(100,200))
  now=100;board.frame(frame(200,200))
  const mid=render(150)[0], end=render(200)[0]
  assert.equal(end.x-mid.x,50)
  const later=render(400)[0]
  if(reduced){assert.equal(later.y,end.y);assert.equal(later.font,end.font)}
  else {assert.ok(later.y<end.y);assert.notEqual(later.font,end.font);assert.ok(render(1100)[0].alpha<1)}
  assert.equal(render(reduced?651:1401).length,0)

  board.frame(frame(200,200,false))
  board.state({round:1,phase:'finished',mode:'race',players})
  board.cheer({targetId:'a',emoji:'🔥'})
  board.cheer({targetId:'b',emoji:'👏'})
  board.cheer({targetId:'c',emoji:'⚡'})
  assert.equal(render(now).length,1)
  assert.equal(text.find(t=>t.str==='👏').x,300)
  assert.ok(!text.some(t=>t.str==='⚡'))
  assert.ok(text.some(t=>t.str==='×'))
  assert.ok(!text.some(t=>t.str===name.str))
  board.state({round:2,phase:'lobby',mode:'race',players})
  assert.equal(render(now).length,0)
  assert.ok(text.some(t=>t.str===name.str))
})

for(const reduced of [false,true])test(`item adds temporary brows and a fading trail (reduced motion: ${reduced})`,()=>{
  let now=0,draw,brows=0,ghosts=0
  const ctx=new Proxy({createRadialGradient:()=>({addColorStop(){}}),createLinearGradient:()=>({addColorStop(){}}),stroke(){if(this.strokeStyle==='#fff1b8')brows++;if(this.globalAlpha>0&&this.globalAlpha<1)ghosts++},globalAlpha:1},{get:(o,k)=>o[k]??(()=>{})})
  const arena=runInNewContext(`${source}\narena`,{matchMedia:()=>({matches:reduced}),window:{devicePixelRatio:1},ResizeObserver:class{observe(){}},requestAnimationFrame:fn=>{draw=fn;return 1},performance:{now:()=>now}})
  const board=arena({offsetWidth:840,clientWidth:840,getContext:()=>ctx})
  board.state({round:1,phase:'running',mode:'race',players:[{id:'a',slot:0,name:'가나다라마바사'}]})
  board.cheer({id:'a',targetId:'a',emoji:'🔥'})
  function render(x,effect){
    now+=100;board.frame({time:now/100,balls:[{id:'a',x,y:100,r:11,slot:0,alive:true,effect}],events:[],pegs:[]})
    brows=ghosts=0;draw(now+100);ctx.globalAlpha=1
    return [brows,ghosts]
  }
  assert.deepEqual(render(100,null),[0,0]);assert.equal(render(115,'capture')[0],2)
  assert.deepEqual(render(130,'capture'),[2,reduced?0:1]);assert.deepEqual(render(145,null),[0,0])
})

for(const reduced of [false,true])test(`impact sparks are local, strength-gated and short-lived (reduced: ${reduced})`,()=>{
  let now=100,draw,sparks=0
  const ctx=new Proxy({createRadialGradient:()=>({addColorStop(){}}),createLinearGradient:()=>({addColorStop(){}}),stroke(){if(this.strokeStyle==='#fff5db')sparks++}},{get:(o,k)=>o[k]??(()=>{})})
  const arena=runInNewContext(`${source}\narena`,{matchMedia:()=>({matches:reduced}),window:{devicePixelRatio:1},ResizeObserver:class{observe(){}},requestAnimationFrame:fn=>{draw=fn;return 1},performance:{now:()=>now}})
  const board=arena({offsetWidth:840,clientWidth:840,getContext:()=>ctx})
  board.state({round:1,phase:'running',mode:'race',players:[{id:'a',slot:0,name:'가나다라마바사'}]})
  board.cheer({id:'a',targetId:'a',emoji:'🔥'})
  const frame=(impact,type='hit')=>board.frame({time:now/1000,balls:[{id:'a',x:100,y:100,r:11,slot:0,alive:true}],events:[{type,id:'a',seq:1,time:now/1000,impact,x:100,y:100}],pegs:[]})
  frame(.3);draw(160);assert.equal(sparks,0)
  now=500;frame(.9);draw(650);assert.equal(sparks,reduced?0:6)
  // The event is scheduled 140 ms after receipt, then lives for 380 ms.
  sparks=0;draw(1021);assert.equal(sparks,0)
  now=1100;frame(1,'item');draw(1250);assert.equal(sparks,reduced?0:10)
})
