import test from 'node:test'
import assert from 'node:assert/strict'
import {createRound, frame, ranking, step} from '../engine.mjs'
const seats=Array.from({length:12},(_,i)=>({id:`m${i}`,slot:i,x:i%7,y:Math.floor(i/7)}))
const round=(n=3)=>createRound('duel',seats.slice(0,n),{random:()=>.31})
const put=(b,x,y,vx=0,vy=0)=>Object.assign(b,{x,y,vx,vy})
const tick=g=>step(g,1/120)

test('duel starts in the yellow room with one floor knife behind a numbered gate; only real impacts remove one HP',()=>{
 const g=round(12),f=frame(g)
 assert.equal(f.duel.gate.hp,67);assert.ok(f.duel.knife)
 assert.ok(f.balls.every(b=>!b.weapon&&b.x<260&&b.y<150))
 const [a]=g.balls,{x,y,w}=g.duel.gate
 put(a,x+w/2,y-a.r-1,0,300);tick(g)
 assert.equal(g.duel.gate.hp,66);assert.equal(a.vy,-300)
 tick(g);assert.equal(g.duel.gate.hp,66)
 g.duel.gate.hp=1;put(a,x+w/2,y-a.r-1,0,300);tick(g)
 assert.equal(g.duel.gate.hp,0);assert.ok(a.vy>0)
 for(let i=0;i<45;i++)tick(g)
 assert.ok(a.y>200)
})


test('unarmed contact swaps directions without reducing speed',()=>{
 const g=round(2),[a,b]=g.balls
 put(a,120,80,320,0);put(b,142,80,-320,0);tick(g)
 assert.equal(a.vx,-320);assert.equal(b.vx,320);assert.ok(a.alive&&b.alive)
})

test('one KO drops one knife, the attacker is briefly locked out, and a rival can steal it and win',()=>{
 const g=round(),[a,b,c]=g.balls
 g.duel.gate.hp=0;g.balls.forEach(p=>p.inArena=true)
 put(a,445,320);put(b,585,310);put(c,650,335);tick(g)
 assert.equal(a.weapon,'dagger');assert.equal(frame(g).duel.knife,null)
 put(a,500,300,320,0);put(b,522,300,-320,0);tick(g)
 assert.equal(a.weapon,null);assert.equal(b.alive,false);assert.equal(g.events.at(-1).type,'ko')
 const drop=frame(g).duel.knife;assert.ok(drop)
 put(a,drop.x,drop.y);tick(g);assert.equal(a.weapon,null)
 put(c,drop.x+6,drop.y);tick(g);assert.equal(c.weapon,'dagger');assert.equal(frame(g).duel.knife,null)
 const mark={x:b.x,y:b.y};put(c,550,320,-320,0);put(a,528,320,320,0);tick(g)
 assert.deepEqual({x:b.x,y:b.y},mark);assert.equal(g.done,true);assert.equal(ranking(g)[0].id,c.id)
 assert.equal(g.events.at(-1).type,'winner');assert.equal(g.events.filter(e=>e.type==='ko').length,2)
})

test('the same attacker can pick up the dropped knife after the cooldown expires',()=>{
 const g=round(),[a,b,c]=g.balls
 g.duel.gate.hp=0;g.balls.forEach(p=>p.inArena=true)
 put(a,445,320);put(b,585,310);put(c,650,335);tick(g)
 put(a,500,300,320,0);put(b,522,300,-320,0);tick(g)
 for(let i=0;i<35;i++){const {x,y}=frame(g).duel.knife;put(a,x,y);tick(g);assert.equal(a.weapon,null)}
 for(let i=0;i<3&&!a.weapon;i++){const {x,y}=frame(g).duel.knife;put(a,x,y);tick(g)}
 assert.equal(a.weapon,'dagger')
})


test('ricochet hammer only KOs during its wall charge and drops once',()=>{
 const g=createRound('duel',seats.slice(0,3),{random:()=>.31,duelWeapon:'hammer'}),[a,b,c]=g.balls
 assert.equal(frame(g).duel.weapon,'hammer')
 g.duel.gate.hp=0;g.balls.forEach(p=>p.inArena=true)
 put(a,445,320);put(b,585,310);put(c,650,335);tick(g)
 assert.equal(a.weapon,'hammer');assert.equal(frame(g).balls[0].charged,false)
 put(a,500,300,320,0);put(b,522,300,-320,0);tick(g);assert.ok(b.alive)
 put(a,35,265,-320,0);put(b,120,300);tick(g)
 assert.equal(a.vx,320);assert.equal(frame(g).balls[0].charged,true)
 assert.ok(g.events.some(e=>e.type==='charge'&&e.weapon==='hammer'))
 put(a,500,300,320,0);put(b,522,300,-320,0);tick(g)
 assert.equal(b.alive,false);assert.equal(a.weapon,null);assert.ok(frame(g).duel.knife)
 assert.equal(g.events.filter(e=>e.type==='ko').length,1)
 const {x,y}=frame(g).duel.knife;put(a,x,y);tick(g);assert.equal(a.weapon,null)
 put(c,x,y);tick(g);assert.equal(c.weapon,'hammer');assert.equal(frame(g).balls[2].charged,false)
})

test('hammer charge expires without slowing the marble',()=>{
 const g=createRound('duel',seats.slice(0,2),{random:()=>.31,duelWeapon:'hammer'}),[a,b]=g.balls
 g.duel.gate.hp=0;g.balls.forEach(p=>p.inArena=true)
 put(a,445,320);put(b,610,350);tick(g);put(a,35,265,-320,0);tick(g)
 for(let i=0;i<86;i++)tick(g)
 assert.equal(frame(g).balls[0].charged,false);assert.equal(a.vx,320);assert.equal(Math.abs(a.vy),0)
})


function arenaWith(weapon){
 const g=createRound('duel',seats.slice(0,4),{random:()=>.31,duelWeapon:weapon})
 g.duel.gate.hp=0;g.balls.forEach((b,i)=>{b.inArena=true;put(b,i===0?445:680+i*25,320)})
 tick(g);assert.equal(g.balls[0].weapon,weapon);return g
}

test('lance hits ahead at range but a side collision only bounces',()=>{
 const g=arenaWith('lance'),[a,b]=g.balls
 put(a,440,290,320,0);put(b,440,312,0,-320);tick(g);assert.ok(b.alive)
 put(a,440,290,320,0);put(b,487,290);tick(g)
 assert.equal(b.alive,false);assert.ok(Math.hypot(a.x-b.x,a.y-b.y)>a.r+b.r)
 assert.equal(a.weapon,null);assert.ok(frame(g).duel.knife)
})

test('boomerang launches on reflection, returns on a miss, and drops on its first outbound hit',()=>{
 const g=arenaWith('boomerang'),[a,b,c]=g.balls
 put(a,35,260,-320,0);tick(g)
 assert.ok(frame(g).duel.flight);assert.equal(frame(g).duel.knife,null)
 for(let i=0;i<160&&frame(g).duel.flight;i++)tick(g)
 assert.equal(frame(g).duel.flight,null);assert.equal(a.weapon,'boomerang');assert.ok(g.events.some(e=>e.type==='catch'))
 put(a,35,260,-320,0);put(b,105,260);put(c,145,260)
 for(let i=0;i<24&&b.alive;i++)tick(g)
 assert.equal(b.alive,false);assert.ok(c.alive);assert.equal(a.weapon,null);assert.ok(frame(g).duel.knife);assert.equal(frame(g).duel.flight,null)
})

test('returning boomerang can KO away from its owner',()=>{
 const g=arenaWith('boomerang'),[a,b]=g.balls
 put(a,35,260,-320,0);tick(g)
 for(let i=0;i<85&&!frame(g).duel.flight?.returning;i++)tick(g)
 const flight=frame(g).duel.flight;assert.equal(flight.returning,true)
 assert.ok(Math.hypot(flight.x-a.x,flight.y-a.y)>40)
 put(b,flight.x,flight.y);tick(g);assert.equal(b.alive,false);assert.equal(a.weapon,null)
})
