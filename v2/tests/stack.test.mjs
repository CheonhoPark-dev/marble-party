import test from 'node:test'
import assert from 'node:assert/strict'
import {createRound,step,frame,ranking} from '../engine.mjs'
const setup=()=>createRound('stack',[{id:'a',slot:0,x:0,y:0},{id:'b',slot:1,x:6,y:0}],{random:()=>0})
test('a warned falling block lands and remains a physical wall',()=>{
 const g=setup(),[a,b]=g.balls
 for(const [i,p] of [a,b].entries())Object.assign(p,{x:600+i*100,y:60,vx:0,vy:0})
 while(!frame(g).stack.warning)step(g,1/30)
 assert.equal(frame(g).stack.cells.length,0)
 while(!frame(g).stack.cells.length)step(g,1/30)
 const {x,y,size}=frame(g).stack.cells[0];Object.assign(a,{x:x+size/2,y:y-a.r-1,vx:0,vy:240});step(g,1/30)
 assert.ok(a.alive&&a.vy<0);assert.ok(a.y<=y-a.r)
})
test('falling collision eliminates only the struck marble and resolves the winner',()=>{
 const g=setup(),[a,b]=g.balls
 Object.assign(a,{x:670,y:200,vx:0,vy:0});Object.assign(b,{x:730,y:60,vx:0,vy:0})
 while(!frame(g).stack.warning)step(g,1/30)
 const tile=frame(g).stack.warning.cells[0];a.x=tile.x+tile.size/2
 while(!g.done)step(g,1/30)
 assert.equal(a.alive,false);assert.ok(b.alive);assert.equal(ranking(g)[0].id,b.id)
})
