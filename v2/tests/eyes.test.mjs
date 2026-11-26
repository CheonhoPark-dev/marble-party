import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {runInNewContext} from 'node:vm'

const source=readFileSync(new URL('../public/board.js',import.meta.url),'utf8').replaceAll('export ','')

test('filled upright eyes shift inside the ring as the marble changes direction',()=>{
  let now=0,draw
  const eyes=[]
  const ctx=new Proxy({ellipse:(x,y,rx,ry,angle)=>eyes.push({x,y,rx,ry,angle}),createRadialGradient:()=>({addColorStop(){}}),createLinearGradient:()=>({addColorStop(){}})},{get:(o,k)=>o[k]??(()=>{})})
  const arena=runInNewContext(`${source}\narena`,{matchMedia:()=>({matches:true}),window:{devicePixelRatio:1},ResizeObserver:class{observe(){}},requestAnimationFrame:fn=>{draw=fn;return 1},performance:{now:()=>now}})
  const board=arena({offsetWidth:840,clientWidth:840,getContext:()=>ctx})
  board.state({round:1,phase:'running',mode:'race'})
  function render(x,y){
    now+=100
    board.frame({time:now/100,balls:[{x,y,r:11,slot:0,alive:true}],events:[],pegs:[]})
    eyes.length=0;draw(now+100)
    assert.equal(eyes.length,2)
    for(const e of eyes){assert.ok(e.ry>e.rx);assert.equal(e.angle,0);assert.ok(Math.hypot(e.x-x,e.y-y)+e.ry<11)}
    return {x:(eyes[0].x+eyes[1].x)/2-x,y:(eyes[0].y+eyes[1].y)/2-y}
  }
  assert.ok(Math.abs(render(100,100).x)<.1)
  assert.ok(render(110,100).x>2,'eyes should look right')
  assert.ok(render(100,100).x< -2,'eyes should look left after bouncing')
  assert.ok(render(100,90).y< -2,'eyes should look up')
  assert.ok(render(100,100).y>2,'eyes should look down')
})

for(const reduced of [false,true])test(`item adds temporary brows and a fading trail (reduced motion: ${reduced})`,()=>{
  let now=0,draw,brows=0,ghosts=0
  const ctx=new Proxy({createRadialGradient:()=>({addColorStop(){}}),createLinearGradient:()=>({addColorStop(){}}),stroke(){if(this.strokeStyle==='#fff1b8')brows++;if(this.globalAlpha>0&&this.globalAlpha<1)ghosts++},globalAlpha:1},{get:(o,k)=>o[k]??(()=>{})})
  const arena=runInNewContext(`${source}\narena`,{matchMedia:()=>({matches:reduced}),window:{devicePixelRatio:1},ResizeObserver:class{observe(){}},requestAnimationFrame:fn=>{draw=fn;return 1},performance:{now:()=>now}})
  const board=arena({offsetWidth:840,clientWidth:840,getContext:()=>ctx})
  board.state({round:1,phase:'running',mode:'race'})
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
  board.state({round:1,phase:'running',mode:'race'})
  const frame=(impact,type='hit')=>board.frame({time:now/1000,balls:[{id:'a',x:100,y:100,r:11,slot:0,alive:true}],events:[{type,id:'a',seq:1,time:now/1000,impact,x:100,y:100}],pegs:[]})
  frame(.3);draw(160);assert.equal(sparks,0)
  now=500;frame(.9);draw(650);assert.equal(sparks,reduced?0:6)
  // The event is scheduled 140 ms after receipt, then lives for 380 ms.
  sparks=0;draw(1021);assert.equal(sparks,0)
  now=1100;frame(1,'item');draw(1250);assert.equal(sparks,reduced?0:10)
})
