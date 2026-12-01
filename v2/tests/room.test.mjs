import test from 'node:test'
import assert from 'node:assert/strict'
import {once} from 'node:events'
import {WebSocket} from 'ws'
import {startServer} from '../server.mjs'
const post=(base,path,body={},headers={})=>fetch(base+path,{method:'POST',headers:{'Content-Type':'application/json',...headers},body:JSON.stringify(body)})
async function api(base,path,body){const res=await post(base,path,body);assert.equal(res.status,201);return res.json()}
function client(base,credentials){
  const ws=new WebSocket(base.replace('http','ws')+'/socket'),queue=[],waiters=[]
  ws.on('open',()=>ws.send(JSON.stringify({type:'auth',...credentials})))
  ws.on('message',raw=>{const m=JSON.parse(raw),i=waiters.findIndex(w=>w.pred(m));if(i<0)queue.push(m);else waiters.splice(i,1)[0].receive(m)})
  return {ws,send:(type,data={})=>ws.send(JSON.stringify({type,...data})),wait:(pred)=>new Promise((resolve,reject)=>{
    const i=queue.findIndex(pred);if(i>=0){resolve(queue.splice(i,1)[0]);return}
    const t=setTimeout(()=>reject(Error('Timed out waiting for '+pred)),4000);waiters.push({pred,receive:m=>{clearTimeout(t);resolve(m)}})
  })}
}
const state=phase=>m=>m.type==='state'&&m.phase===phase
const errorMessage=m=>m.type==='notice'&&!m.ok
async function fixture(t,options={}){const app=await startServer({host:'127.0.0.1',port:0,countdown:150,duration:.4,...options});t.after(()=>app.close());return `http://127.0.0.1:${app.port}`}
test('HTTP + sockets: host authority, room isolation, QR, move, lock, reconnect, result and next in every mode',async t=>{
  const base=await fixture(t),room=await api(base,'/api/rooms'),other=await api(base,'/api/rooms'),host=client(base,room),otherHost=client(base,other)
  assert.equal(room.joinUrl,`${base}/?room=${room.code}`);assert.ok(room.token.length>=40);assert.notEqual(room.code,other.code)
  const image=await fetch(`${base}/api/rooms/${room.code}/qr.png`);assert.equal(image.headers.get('content-type'),'image/png');assert.equal(Buffer.from(await image.arrayBuffer()).readUInt32BE(),0x89504e47)
  await host.wait(state('lobby'));await otherHost.wait(state('lobby'));host.send('start');assert.match((await host.wait(errorMessage)).message,/2명/)
  const join=`/api/rooms/${room.code}/join`,first=await api(base,join,{name:'<달>'}),second=await api(base,join,{name:'별'});let a=client(base,first);const b=client(base,second)
  await a.wait(m=>state('lobby')(m)&&m.players.every(p=>p.online));await b.wait(state('lobby'))
  a.send('move',{key:'ArrowRight'});let s=await a.wait(m=>state('lobby')(m)&&m.players[0].x===3);assert.equal(s.players[0].name,'<달>');assert.ok(!JSON.stringify(s).includes(first.token))
  a.send('move',{key:'ArrowRight'});assert.match((await a.wait(errorMessage)).message,/다른 구슬/)
  for(let i=0;i<4;i++)a.send('move',{key:'ArrowLeft'});assert.match((await a.wait(errorMessage)).message,/끝/)
  a.send('start');assert.match((await a.wait(errorMessage)).message,/진행자/)
  otherHost.send('start');assert.match((await otherHost.wait(errorMessage)).message,/2명/)
  const wrong=client(base,{...first,code:other.code});assert.equal((await once(wrong.ws,'close'))[0],4003)
  host.send('select',{mode:'random'});await host.wait(m=>state('lobby')(m)&&['territory','race','survival','ring','duel','tag','stack'].includes(m.mode))
  for(const [i,mode] of ['territory','race','survival','ring','duel','tag','stack'].entries()){
    host.send('select',{mode});const preview=await host.wait(m=>state('lobby')(m)&&m.mode===mode&&m.round===i+1&&m.players.length===2&&m.players.every(p=>p.online)&&m.players[0].x===0);assert.ok(preview.layout?.balls.length===2,'show the real spawn layout before start')
    host.send('start');s=await host.wait(m=>state('countdown')(m)&&m.round===i+1);const phone=await a.wait(m=>state('countdown')(m)&&m.round===i+1);assert.equal(s.startsAt,phone.startsAt);assert.equal(s.mode,mode);assert.deepEqual(s.layout,preview.layout);assert.deepEqual(phone.layout,preview.layout)
    a.send('move',{key:'ArrowDown'});assert.match((await a.wait(errorMessage)).message,/잠겼/);assert.equal((await post(base,join,{name:'늦음'})).status,409)
    if(i===0){a.ws.close();await once(a.ws,'close');a=client(base,first);const restored=await a.wait(m=>m.type==='state');assert.equal(restored.players.length,2);assert.equal(restored.players[0].x,0)}
    await host.wait(m=>state('running')(m)&&m.round===i+1);const f=await host.wait(m=>m.type==='frame'&&m.round===i+1);assert.equal(f.balls.length,2);assert.ok(f.ranking.length===2)
    s=await host.wait(state('finished'));assert.equal(s.result[0].rank,1);assert.equal(s.result.length,2);await a.wait(state('finished'))
    host.send('next');s=await a.wait(m=>state('lobby')(m)&&m.round===i+2);assert.equal(s.players.length,2);assert.equal(s.players[0].id,first.id)
  }
})
test('bounds and recovery: malformed body, oversized messages, room capacity, expired seats, idle cleanup',async t=>{
  const base=await fixture(t,{grace:250,idle:2600}),room=await api(base,'/api/rooms'),join=`/api/rooms/${room.code}/join`
  assert.equal((await post(base,join,{name:'\u202ehigh'})).status,400);assert.equal((await post(base,join,{name:'  '})).status,400)
  assert.equal((await post(base,join,{name:'가'.repeat(13)})).status,400);assert.equal((await post(base,join,{name:'x'.repeat(3000)})).status,413)
  assert.equal((await post(base,'/api/rooms',{}, {Origin:'http://unrelated.invalid'})).status,403)
  const slots=await Promise.all(Array.from({length:12},(_,i)=>api(base,join,{name:`구슬${i}`})));assert.equal((await post(base,join,{name:'초과'})).status,409)
  const a=client(base,slots[0]);let s=await a.wait(state('lobby'));assert.equal(new Set(s.players.map(p=>p.x+','+p.y)).size,12)
  s=await a.wait(m=>state('lobby')(m)&&m.players.length===1);assert.equal(s.players[0].id,slots[0].id)
  const malformed=client(base,{...room,code:{toString:1}});assert.equal((await once(malformed.ws,'close'))[0],4003)
  const giant=client(base,room);await giant.wait(state('lobby'));giant.ws.send('a'.repeat(4096));assert.equal((await once(giant.ws,'close'))[0],1009)
  assert.equal((await once(a.ws,'close'))[0],4004);assert.equal((await post(base,join,{name:'새 구슬'})).status,404)
})
test('reverse proxy uses configured public origin only',async t=>{
  const base=await fixture(t,{publicOrigin:'https://arcade.example'}),r=await api(base,'/api/rooms');assert.equal(r.joinUrl,`https://arcade.example/?room=${r.code}`)
})
test('12 players receive compact live standings, reconnect mid-round and keep unique seats for the rematch',async t=>{
  const base=await fixture(t,{countdown:200,duration:1.6}),r=await api(base,'/api/rooms')
  let host=client(base,r);await host.wait(state('lobby'))
  const credentials=await Promise.all(Array.from({length:12},(_,i)=>api(base,`/api/rooms/${r.code}/join`,{name:`선수 ${i+1}`})))
  const clients=credentials.map(c=>client(base,c));await host.wait(m=>state('lobby')(m)&&m.players.filter(s=>s.online).length===12)
  host.send('start');const starts=await Promise.all(clients.map(c=>c.wait(state('countdown'))));assert.ok(starts.every(s=>s.entrants.length===12&&s.startsAt===starts[0].startsAt))
  const live=m=>m.type==='live'&&m.round===1
  const first=await Promise.all(clients.map(c=>c.wait(live)))
  const ids=credentials.map(c=>c.id).sort()
  assert.equal(first[0].time,0);assert.equal(first[0].duration,1.6)
  assert.deepEqual(first[0].ranking.map(row=>row.id).sort(),ids);assert.ok(first[0].ranking.every(row=>row.rank>=1&&row.text))
  assert.deepEqual([...first[0].alive].sort(),ids);assert.ok(first.every(m=>JSON.stringify(m)===JSON.stringify(first[0])))
  const wire=JSON.stringify(first[0]);assert.ok(Buffer.byteLength(wire)<=2048);assert.ok(!wire.includes('token'))
  assert.ok([r,...credentials].every(c=>!wire.includes(c.token)))
  await host.wait(state('running'));host.ws.close();await once(host.ws,'close');host=client(base,r);await host.wait(state('running'));assert.equal((await host.wait(m=>m.type==='frame')).balls.length,12)
  const update=await clients[0].wait(live);assert.ok(update.time>0)
  clients[0].ws.close();await once(clients[0].ws,'close');clients[0]=client(base,credentials[0])
  await clients[0].wait(state('running'));const restored=await clients[0].wait(live)
  assert.ok(restored.time>=update.time);assert.equal(restored.ranking.length,12);assert.deepEqual([...restored.alive].sort(),ids)
  const result=await host.wait(state('finished'));assert.equal(result.result.length,12);host.send('next');const lobby=await clients[0].wait(m=>state('lobby')(m)&&m.round===2)
  assert.equal(new Set(lobby.players.map(s=>s.slot)).size,12);assert.equal(new Set(lobby.players.map(s=>s.id)).size,12)
})

test('cheers validate emoji, phase and target, broadcast to the room and keep a per-seat cooldown across rounds',async t=>{
  const base=await fixture(t,{countdown:400}),room=await api(base,'/api/rooms'),host=client(base,room),join=`/api/rooms/${room.code}/join`
  const first=await api(base,join,{name:'로즈'}),second=await api(base,join,{name:'민트'}),a=client(base,first),b=client(base,second)
  await host.wait(m=>state('lobby')(m)&&m.players.length===2&&m.players.every(p=>p.online))
  a.send('cheer',{emoji:'🔥'});assert.equal((await a.wait(errorMessage)).message,'경기가 시작되면 응원할 수 있어요.')
  host.send('start');await a.wait(state('countdown'))
  for(const emoji of ['💥',1]){
    a.send('cheer',{emoji});assert.equal((await a.wait(errorMessage)).message,'사용할 수 없는 응원이에요.')
  }
  for(const targetId of ['missing',false]){
    a.send('cheer',{emoji:'🔥',targetId});assert.equal((await a.wait(errorMessage)).message,'응원할 구슬을 찾을 수 없어요.')
  }
  a.send('cheer',{emoji:'👏',targetId:second.id})
  const isCheer=m=>m.type==='cheer',events=await Promise.all([host,a,b].map(c=>c.wait(isCheer)))
  const {at}=events[0];assert.ok(Number.isSafeInteger(at)&&at>0)
  for(const m of events)assert.deepEqual(m,{type:'cheer',id:first.id,targetId:second.id,emoji:'👏',at})
  a.send('cheer',{emoji:'⚡'});assert.equal((await a.wait(errorMessage)).message,'잠시 후 다시 응원할 수 있어요.')
  await a.wait(state('finished'))
  b.send('cheer',{emoji:'😱'});const own=await host.wait(isCheer);assert.equal(own.id,second.id);assert.equal(own.targetId,second.id)
  host.send('next');await host.wait(m=>state('lobby')(m)&&m.round===2);host.send('start');await b.wait(m=>state('countdown')(m)&&m.round===2)
  b.send('cheer',{emoji:'🔥',targetId:null});assert.equal((await b.wait(errorMessage)).message,'잠시 후 다시 응원할 수 있어요.')
})

test('eight-player cup locks the roster and awards each round exactly once',async t=>{
 const base=await fixture(t,{grace:10}), h=await api(base,'/api/rooms'),host=client(base,h),join=`/api/rooms/${h.code}/join`
 const creds=[],clients=[]
 for(let i=0;i<8;i++){creds.push(await api(base,join,{name:`구슬 ${i}`}));clients.push(client(base,creds[i]));await clients[i].wait(m=>state('lobby')(m)&&m.players[i]?.online)}
 host.send('cup',{enabled:true});await host.wait(m=>state('lobby')(m)&&m.cup&&m.mode==='race')
 for(const [i,mode] of ['race','duel','territory'].entries()){
  host.send('start');const started=await host.wait(m=>state('countdown')(m)&&m.cup?.index===i);assert.equal(started.mode,mode);assert.deepEqual(started.entrants,creds.map(c=>c.id))
  const result=await host.wait(m=>state('finished')(m)&&m.cup?.index===i)
  assert.equal(result.cup.standings.reduce((sum,r)=>sum+r.total,0),28*(i+1));assert.equal(result.cup.complete,i===2)
  if(i===0){clients[0].ws.close();await once(clients[0].ws,'close')}
  host.send('next');const lobby=await host.wait(m=>state('lobby')(m)&&m.round===i+2)
  if(i<2){assert.equal((await post(base,join,{name:'늦음'})).status,409);host.send('select',{mode:'ring'});await host.wait(errorMessage)}
  if(i===1){clients[0]=client(base,creds[0]);const s=await clients[0].wait(m=>state('lobby')(m)&&m.cup?.index===2);assert.ok(s.cup.standings.some(r=>r.id===creds[0].id));assert.equal(s.players[0].slot,0)}
  if(i===2){assert.equal(lobby.cup,null);assert.equal((await post(base,join,{name:'다음 컵'})).status,201)}
 }
})
