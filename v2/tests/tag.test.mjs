import test from 'node:test'
import assert from 'node:assert/strict'
import {createRound,step,frame,ranking} from '../engine.mjs'
const setup=(n=3)=>createRound('tag',Array.from({length:n},(_,i)=>({id:String(i),slot:i,x:i,y:1})),{random:()=>0})
const place=(b,x,y,vx=0)=>Object.assign(b,{x,y,vx,vy:0})
const bump=(a,b)=>{place(a,400,220,200);place(b,421,220,-200)}
test('first collision lights the fuse; further handoffs retain its deadline',()=>{
 const g=setup(),[a,b,c]=g.balls;place(c,680,320);assert.equal(frame(g).tag.remaining,null)
 bump(a,b);step(g,1/30);assert.equal(frame(g).tag.holder,b.id);assert.ok(frame(g).tag.remaining>0)
 const deadline=g.tag.deadline
 bump(b,a);step(g,1/30);assert.equal(frame(g).tag.holder,b.id)
 place(a,150,140);step(g,1/30);bump(b,c);step(g,1/30)
 assert.equal(frame(g).tag.holder,c.id);assert.equal(g.tag.deadline,deadline)
})
test('an unlit holder cannot explode; quiet play closes the real walls',()=>{
 const g=setup(2),[a,b]=g.balls;place(a,80,70,-200);place(b,670,260)
 g.time=14;step(g,1/30);assert.ok(g.margin>0);assert.equal(frame(g).tag.remaining,null);assert.ok(a.alive)
 place(a,g.margin+a.r+.5,110,-200);step(g,1/30);assert.equal(a.vx,200)
})
test('expiry precedes handoff, only the holder is eliminated, and last survivor wins',()=>{
 const g=setup(2),[a,b]=g.balls;bump(a,b);step(g,1/30)
 g.time=g.tag.deadline-.01;bump(b,a);step(g,1/30)
 assert.equal(b.alive,false);assert.ok(a.alive&&g.done);assert.equal(ranking(g)[0].id,a.id)
 assert.equal(g.events.filter(e=>e.type==='tag-burst').length,1)
})
test('new holder after a burst begins with a fresh unlit token',()=>{
 const g=setup(),[a,b,c]=g.balls;place(c,650,340);bump(a,b);step(g,1/30)
 g.time=g.tag.deadline;step(g,1/30);assert.equal(frame(g).tag.holder,null)
 step(g,.7);assert.ok(frame(g).tag.holder);assert.equal(frame(g).tag.remaining,null);assert.equal(g.balls.filter(b=>b.alive).length,2)
})
