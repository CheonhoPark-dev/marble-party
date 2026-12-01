import {initStack,stepStack,stackFrame} from './stack.mjs'
import {initDuel, stepDuel, duelFrame} from './duel.mjs'

export const WIDTH = 840
export const HEIGHT = 440
export const GRID = {cols: 7, rows: 5}
export const COLORS = ['#e3fa82', '#ff91b3', '#89bcff', '#ffa25c', '#75e5d1', '#c3a2ff', '#ffdf81', '#f97870', '#93e1ff', '#cdd1db', '#acdd9a', '#eda5de']
export const MODES = ['territory', 'race', 'survival', 'ring', 'duel', 'tag', 'stack']
export const DURATIONS = {territory: 28, race: 35, survival: 38, ring: 24, duel: 60, tag: 52, stack: 36}
export const TILES = {cols: 30, rows: 16}
const R = 11
const TAU = 2 * Math.PI
const RING = {x: WIDTH/2, y: HEIGHT/2, initial: 16, count: 24, speed: 210, maxSpeed: 255}
const clamp = (n, lo, hi) => Math.max(lo, Math.min(n, hi))
const round = n => Math.round(n * 100) / 100
export const direction = new Map([['ArrowLeft', [-1, 0]], ['ArrowRight', [1, 0]], ['ArrowUp', [0, -1]], ['ArrowDown', [0, 1]]])

export function moveSeat(seats, seat, key) {
  if (!direction.has(key)) return '방향키를 선택해 주세요.'
  const [dx, dy] = direction.get(key)
  const x = seat.x + dx, y = seat.y + dy
  if (x < 0 || x >= GRID.cols || y < 0 || y >= GRID.rows) return '경기장 끝이에요. 다른 방향으로 움직여 주세요.'
  if (seats.some(s => s !== seat && s.x === x && s.y === y)) return '이미 다른 구슬이 있는 칸이에요.'
  Object.assign(seat, {x, y})
  return null
}

export function createRound(mode, seats, {duration = DURATIONS[mode], random = Math.random, duelWeapon = 'dagger'} = {}) {
  if (!MODES.includes(mode) || seats.length < 2 || seats.length > 12) throw new Error('Invalid round')
  const balls = seats.map((s, i) => {
    const angle = (random() * TAU + i * 2.4), roll = random()
    const speed = mode === 'territory' ? 220 + roll * 28 : mode === 'stack' ? 235 : mode === 'tag' ? 292 : 133 + roll * 18
    return {id: s.id, slot: s.slot, x: mode === 'race' ? 15 + s.x * 16 : WIDTH * (s.x + .5) / GRID.cols,
      y: HEIGHT * (s.y + .5) / GRID.rows + (mode === 'race' ? (s.x % 2 - .5) * 20 : 0), vx: mode === 'race' ? 50 : speed * Math.cos(angle),
      vy: mode === 'race' ? 25 * Math.sin(angle) : speed * Math.sin(angle), r: R, alive: true,
      score: 0, finish: null, out: null, boost: 0, big: 0, effect: null, effectUntil: 0, phase: angle}
  })
  const game = {mode, random, duration, time: 0, balls, events: [], serial: 0, done: false, margin: 0,
    tileGrid: TILES, tiles: [], pegs: [], items: [], hazard: null, nextItem: .8, nextHazard: 1.5, itemSerial: 0}
  if (mode === 'territory') {
    dealTerritory(game, seats)
  }
  if (mode === 'stack') game.stack=initStack()
  if (mode === 'tag') game.tag={holder:balls[Math.floor(random()*balls.length)].id,deadline:null,lock:null,dealAt:null,quietSince:0}
  if (mode === 'duel') initDuel(game, seats, duelWeapon)
  if (mode === 'ring') {
    game.brokenRings = 0
    balls.forEach((b,i)=>{
      b.x = RING.x + (seats[i].x - 3) * 16
      b.y = RING.y + (seats[i].y - 2) * 16
      b.r = 7.5
      const angle = b.phase
      b.vx = RING.speed * Math.cos(angle); b.vy = RING.speed * Math.sin(angle)
    })
  }
  if (mode === 'race') {
    for (let col = 0; col < 7; col++) {
      for (let i = 0; i < 4; i++) game.pegs.push({x: 138 + 96 * col, y: 35 + i * 111 + (col % 2) * 48, r: 14 + (col % 3) * 2})
    }
  }
  return game
}

// Partition the full field into congruent rectangles. Choose the factor pair
// closest to square, then make the tile grid divisible along both axes.
function dealTerritory(g, seats) {
  const n = seats.length
  let across = n, down = 1, best = Infinity
  for (let c = 1; c <= n; c++) {
    if (n % c) continue
    const r = n / c, distortion = Math.abs(Math.log((WIDTH / c) / (HEIGHT / r)))
    if (distortion < best) { across = c; down = r; best = distortion }
  }
  const wide = Math.round(TILES.cols / across), tall = Math.round(TILES.rows / down)
  const cols = wide * across, rows = tall * down
  g.tileGrid = {cols, rows}
  const ordered = seats.map((seat,i)=>({seat, ball:g.balls[i]})).sort((a,b)=>a.seat.y-b.seat.y || a.seat.x-b.seat.x)
  for (let row=0; row<down; row++) {
    const band = ordered.slice(row*across,(row+1)*across).sort((a,b)=>a.seat.x-b.seat.x || a.seat.y-b.seat.y)
    band.forEach(({seat,ball}, col)=>{
      // The chosen lobby cell still affects placement, within the assigned rectangle.
      ball.x = (col + .25 + .5 * (seat.x + .5) / GRID.cols) * WIDTH / across
      ball.y = (row + .25 + .5 * (seat.y + .5) / GRID.rows) * HEIGHT / down
      ball.score = wide*tall
      for(let y=row*tall;y<(row+1)*tall;y++) for(let x=col*wide;x<(col+1)*wide;x++) g.tiles[y*cols+x]=ball.slot
    })
  }
}

function event(g, type, b, impact = 0, kind) {
  if (g.events.length === 48) g.events.shift()
  g.events.push({seq: ++g.serial, time: round(g.time), type, id: b.id, x: round(b.x), y: round(b.y), impact: round(clamp(impact, 0, 1)), kind})
}
function claim(g, b, index, previous = g.tiles[index]) {
  if (previous === b.slot) return
  if (previous !== -1) g.balls.find(p => p.slot === previous).score--
  g.tiles[index] = b.slot
  b.score++
}
// Sweep the circle along one axis; only the first foreign tile acts as a wall.
function territoryAxis(g, b, axis, distance) {
  if (!distance) return
  const {cols, rows} = g.tileGrid
  const tileWidth = WIDTH / cols, tileHeight = HEIGHT / rows
  const horizontal = axis === 'x', other = horizontal ? 'y' : 'x'
  const size = horizontal ? tileWidth : tileHeight, crossSize = horizontal ? tileHeight : tileWidth
  const count = horizontal ? cols : rows, crossCount = horizontal ? rows : cols
  const sign = Math.sign(distance), from = b[axis], to = from + distance, cross = b[other]
  let hit = -1, travel = Infinity
  for (let j = Math.max(0, Math.floor((cross - b.r) / crossSize)); j < crossCount && j * crossSize < cross + b.r; j++) {
    const gap = Math.max(j * crossSize - cross, cross - (j + 1) * crossSize, 0)
    if (gap >= b.r) continue
    const reach = Math.sqrt(b.r ** 2 - gap ** 2)
    const lo = Math.max(0, Math.floor((Math.min(from, to) - reach) / size))
    for (let i = lo; i < count && i * size <= Math.max(from, to) + reach; i++) {
      const index = horizontal ? j * cols + i : i * cols + j
      if (g.tiles[index] === b.slot || g.tiles[index] === -1) continue
      const face = (i + (sign < 0 ? 1 : 0)) * size
      // If another player paints underneath this marble, let it exit that cell.
      if ((face - from) * sign < 0) continue
      const offset = Math.max(0, (face - from) * sign - reach)
      if (offset <= Math.abs(distance) && offset < travel) { travel = offset; hit = index }
    }
  }
  if (hit < 0) { b[axis] = to; return }
  b[axis] = from + sign * travel
  const velocity = `v${axis}`
  b[velocity] *= -1
  claim(g, b, hit)
  const powerRadius = b.big > g.time ? 2 : b.boost > g.time ? 1 : 0
  if (powerRadius) paint(g, b, powerRadius, hit)
  event(g, 'hit', b, Math.abs(b[velocity]) / 260, 'territory')
  // Use the remaining step to move away from the tile, not through it.
  b[axis] -= sign * (Math.abs(distance) - travel)
}
function paint(g, b, radius, center) {
  const {cols, rows} = g.tileGrid
  const cx = center == null ? Math.floor(b.x / WIDTH * cols) : center % cols
  const cy = center == null ? Math.floor(b.y / HEIGHT * rows) : Math.floor(center / cols)
  for (let y = Math.max(0, cy - radius); y <= Math.min(rows - 1, cy + radius); y++) {
    for (let x = Math.max(0, cx - radius); x <= Math.min(cols - 1, cx + radius); x++) {
      if ((x - cx) ** 2 + (y - cy) ** 2 > radius ** 2) continue
      const index = y * cols + x, previous = g.tiles[index]
      claim(g, b, index, previous)
    }
  }
}
function spawnItem(g) {
  // Drop ahead of a real marble, with enough scatter that rivals can intercept.
  const b = g.balls[Math.floor(g.random() * g.balls.length)], lead = .23 + g.random() * .24
  const x = clamp(b.x + b.vx * lead + (g.random() - .5) * 38, 24, WIDTH - 24)
  const y = clamp(b.y + b.vy * lead + (g.random() - .5) * 38, 24, HEIGHT - 24)
  if (g.items.length >= 3) g.items.shift()
  g.items.push({id: ++g.itemSerial, x: round(x), y: round(y), kind: ['boost', 'big', 'capture'][Math.floor(g.random() * 3)]})
  g.nextItem = g.time + 1.6 + g.random() * .8
}
function territory(g, b) {
  for (const item of g.items) {
    if (Math.hypot(item.x - b.x, item.y - b.y) > b.r + 16) continue
    g.items.splice(g.items.indexOf(item), 1)
    b.effect = item.kind
    b.effectUntil = g.time + 2
    if (item.kind === 'boost') b.boost = g.time + 3
    if (item.kind === 'big') b.big = g.time + 4
    if (item.kind === 'capture') paint(g, b, 5)
    event(g, 'item', b, 1, item.kind)
    break
  }
}
function walls(g, b) {
  const m = g.margin + b.r
  let impact = 0
  if (b.x < m || b.x > WIDTH - m) {
    b.vx = (b.x < m ? 1 : -1) * Math.abs(b.vx)
    b.x = clamp(b.x, m, WIDTH - m)
    impact = Math.abs(b.vx)
  }
  if (b.y < m || b.y > HEIGHT - m) {
    b.vy = (b.y < m ? 1 : -1) * Math.abs(b.vy)
    b.y = clamp(b.y, m, HEIGHT - m)
    impact = Math.max(impact, Math.abs(b.vy))
  }
  if (impact) event(g, 'hit', b, impact / 170)
}
function contacts(g, onImpact) {
  for (let i = 0; i < g.balls.length; i++) {
    const a = g.balls[i]
    if (!a.alive) continue
    for (const b of g.balls.slice(i + 1)) {
      if (!b.alive) continue
      const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy), overlap = a.r + b.r - d
      if (overlap <= 0) continue
      const nx = d ? dx / d : 1, ny = d ? dy / d : 0
      a.x -= nx * overlap / 2; a.y -= ny * overlap / 2
      b.x += nx * overlap / 2; b.y += ny * overlap / 2
      const approach = (a.vx - b.vx) * nx + (a.vy - b.vy) * ny
      if (approach <= 0) continue
      a.vx -= approach * nx; a.vy -= approach * ny
      b.vx += approach * nx; b.vy += approach * ny
      event(g, 'hit', a, approach / 240)
      onImpact?.(a,b)
    }
  }
}
const FINISH = WIDTH - 27
function race(g, b, dt) {
  if (b.finish !== null) return
  const before = b.x
  b.vx += (61 + 13 * Math.sin(g.time * 1.8 + b.phase) - b.vx) * dt * 2
  b.vy += (41 * Math.sin(g.time * 1.3 + b.phase) - b.vy) * dt * .65
  b.x += b.vx * dt; b.y += b.vy * dt
  for (const p of g.pegs) {
    const dx = b.x - p.x, dy = b.y - p.y, dist = Math.hypot(dx, dy)
    if (dist >= b.r + p.r) continue
    const nx = dx / (dist || 1), ny = dy / (dist || 1)
    const dot = b.vx * nx + b.vy * ny
    b.x = p.x + nx * (p.r + b.r + .1); b.y = p.y + ny * (p.r + b.r + .1)
    if (dot < 0) {
      b.vx -= 1.55 * dot * nx; b.vy -= 1.55 * dot * ny
      b.vy += (ny < 0 ? -1 : 1) * 31
      event(g, 'hit', b, Math.abs(dot) / 72)
    }
  }
  walls(g, b)
  b.score = Math.max(b.score, Math.floor(1000 * b.x / FINISH))
  if (b.x >= FINISH) {
    const fraction = clamp((FINISH - before) / (b.x - before || 1), 0, 1)
    b.finish = Math.round((g.time - dt + dt * fraction) * 1000)
    b.score = 1000; b.x = FINISH
    event(g, 'finish', b, 1)
  }
}
function hazards(g) {
  g.margin = 45 * g.time / g.duration
  if (g.hazard && g.time >= g.hazard.end) g.hazard = null
  if (g.time < g.nextHazard) return
  const alive = g.balls.filter(b => b.alive), target = alive[Math.floor(g.random() * alive.length)]
  const axis = g.random() < .5 ? 'x' : 'y', size = axis === 'x' ? WIDTH : HEIGHT
  const half = 31 + 35 * g.time / g.duration
  const center = clamp(target[axis] + (g.random() - .5) * 120, half, size - half)
  g.hazard = {axis, center: round(center), half: round(half), activeAt: g.time + 1.25, end: g.time + 2.2}
  g.nextHazard = g.time + 2.7 + g.random() * .6
}

function ringArrival(id,duration) {
  return id<RING.initial ? 0 : duration*(.04+(id-RING.initial)*.06)
}
function ringLayer(id,time,duration) {
  const p=clamp(time/duration,0,1), pressure=.62*p+.38*p*p
  const angle = (time*.88 + id*.055*Math.sin(time*.66) + .16*Math.sin(time*1.12)) % TAU
  const incoming=id<RING.initial?0:1-clamp((time-ringArrival(id,duration))/4.25,0,1)
  const r=76+id*7.7-pressure*(34+id*4.2)+320*incoming**1.48
  return {id,x:RING.x,y:RING.y,r,angle,half:.41+.73*p*p}
}
function rollRing(g,b,dt) {
  let time=g.time-dt, left=dt
  // Recheck the next wall with any remaining travel: a fast marble can chain breaks.
  for(let pass=0;pass<=RING.count && left>1e-7;pass++) {
    if(g.brokenRings===RING.count){b.x+=b.vx*left;b.y+=b.vy*left;return}
    if(time+left<ringArrival(g.brokenRings,g.duration)){b.x+=b.vx*left;b.y+=b.vy*left;return}
    const start=ringLayer(g.brokenRings,time,g.duration), end=ringLayer(start.id,time+left,g.duration)
    let px=b.x-start.x,py=b.y-start.y
    const length=Math.hypot(px,py),limit=start.r-b.r
    if(length>limit){px*=limit/length;py*=limit/length}
    const dx=b.vx*left,dy=b.vy*left
    if(Math.hypot(px+dx,py+dy)<=end.r-b.r){b.x=start.x+px+dx;b.y=start.y+py+dy;return}
    let lo=0,hi=1
    for(let i=0;i<16;i++){
      const t=(lo+hi)/2
      if(Math.hypot(px+dx*t,py+dy*t)<=limit+(end.r-start.r)*t)lo=t;else hi=t
    }
    const travel=left*hi
    time+=travel;left-=travel
    const gate=ringLayer(start.id,time,g.duration)
    const angle=Math.atan2(py+dy*hi,px+dx*hi), nx=Math.cos(angle),ny=Math.sin(angle)
    const delta=angle-gate.angle
    b.x=gate.x+nx*(gate.r-b.r);b.y=gate.y+ny*(gate.r-b.r)
    if(Math.abs(Math.atan2(Math.sin(delta),Math.cos(delta)))<gate.half-Math.asin((b.r+2)/gate.r)){
      g.brokenRings++;b.score++
      event(g,'shatter',b,1,'ring')
      const last=g.lastRingBreak, combo=last?.id===b.id && Math.abs(time-last.time)<=.65 ? last.combo+1 : 1
      g.lastRingBreak={id:b.id,time,combo}
      Object.assign(g.events.at(-1),{ring:gate,slot:b.slot,time:round(time),combo})
      const speed=Math.hypot(b.vx,b.vy), multiplier=Math.min(RING.maxSpeed,speed+8)/Math.max(1,speed)
      b.vx*=multiplier;b.vy*=multiplier
      continue
    }
    const outward=b.vx*nx+b.vy*ny, wallSpeed=(start.r-end.r)/(travel+left)
    const kick=2*Math.max(0,outward+wallSpeed)+.1
    b.vx-=kick*nx;b.vy-=kick*ny
    const speed=Math.hypot(b.vx,b.vy)
    if(speed>RING.maxSpeed){b.vx*=RING.maxSpeed/speed;b.vy*=RING.maxSpeed/speed}
    b.x-=nx*.05;b.y-=ny*.05
    event(g,'hit',b,Math.abs(outward)/RING.speed,'ring')
  }
}

function stepTag(g,dt){
  const tag=g.tag
  const record=(type,b,extra={})=>{event(g,type,b,1,'tag');Object.assign(g.events.at(-1),extra,{slot:b.slot})}
  if(tag.deadline!==null&&g.time>=tag.deadline){
    const holder=g.balls.find(b=>b.id===tag.holder)
    holder.alive=false;holder.out=Math.round(tag.deadline*1000)
    record('tag-burst',holder);tag.holder=null;tag.deadline=null;tag.lock=null;tag.dealAt=g.time+.65
    if(g.balls.filter(b=>b.alive).length===1){g.done=true;return}
  }
  if(tag.dealAt!==null&&g.time>=tag.dealAt){
    const alive=g.balls.filter(b=>b.alive), next=alive[Math.floor(g.random()*alive.length)]
    tag.holder=next.id;tag.quietSince=g.time;tag.dealAt=null;record('tag-deal',next)
  }
  // Closing is gradual and never reverses. It changes collision bounds, not camera zoom.
  const quiet=Math.max(0,g.time-tag.quietSince-3)
  g.margin=Math.max(g.margin,Math.min(154,Math.max(0,g.time-3)*2.6+quiet*5))
  if(tag.lock){const [a,b]=tag.lock;if(Math.hypot(a.x-b.x,a.y-b.y)>a.r+b.r+2)tag.lock=null}
  for(const b of g.balls){if(b.alive){b.x+=b.vx*dt;b.y+=b.vy*dt;walls(g,b)}}
  let passed=false
  contacts(g,(a,b)=>{
    if(passed||tag.holder===null||tag.lock?.includes(a)&&tag.lock.includes(b))return
    const from=a.id===tag.holder?a:b.id===tag.holder?b:null
    if(!from)return
    const to=from===a?b:a
    const ignited=tag.deadline===null
    if(ignited)tag.deadline=g.time+Math.max(3.25,4.1+(g.balls.filter(p=>p.alive).length-2)*.09-g.time*.035)
    tag.holder=to.id;tag.lock=[a,b];tag.quietSince=g.time;passed=true
    record('tag-pass',to,{from:from.id,ignited,remaining:round(tag.deadline-g.time)})
  })
  for(const b of g.balls)if(b.alive)walls(g,b)
  g.done=g.time>=g.duration
}

export function step(g, dt) {
  if (g.done || dt <= 0) return
  dt = Math.min(dt, g.duration - g.time)
  g.time += dt
  if (g.mode === 'territory' && g.time >= g.nextItem) spawnItem(g)
  if (g.mode === 'survival') hazards(g)
  if(g.mode==='stack'){stepStack(g,dt,{walls,contacts,event});return}
  if(g.mode==='tag'){stepTag(g,dt);return}
  if(g.mode==='duel'){stepDuel(g,dt,event);g.done=g.done||g.time>=g.duration;return}
  for (const b of g.balls) {
    if (g.mode === 'race') { race(g, b, dt); continue }
    if (g.mode === 'ring') { rollRing(g,b,dt); walls(g,b); continue }
    if (!b.alive) continue
    const speed = b.boost > g.time ? 1.65 : 1
    b.r = b.big > g.time ? 19 : R
    if (g.mode === 'territory') {
      territoryAxis(g, b, 'x', b.vx * dt * speed)
      territoryAxis(g, b, 'y', b.vy * dt * speed)
    } else {
      b.x += b.vx * dt * speed; b.y += b.vy * dt * speed
    }
    walls(g, b)
    if (g.mode === 'territory') territory(g, b)
    else {
      const h = g.hazard
      b.score = Math.round(g.time * 1000)
      if (h && g.time >= h.activeAt && Math.abs(b[h.axis] - h.center) <= h.half + b.r) {
        b.alive = false; b.out = b.score
        event(g, 'out', b, 1)
      }
    }
  }
  if (g.mode !== 'race' && g.mode !== 'ring') contacts(g)
  g.done = g.time >= g.duration || (g.mode === 'race' && g.balls.every(b => b.finish !== null)) ||
    (g.mode === 'ring' && g.brokenRings===RING.count) ||
    (g.mode === 'survival' && g.balls.filter(b => b.alive).length <= 1)
}

export function ranking(g) {
  const rows = g.balls.map(b => {
    let value = b.score, text = `${value}칸`, fraction = value / (g.tiles.length || 1)
    if (g.mode === 'race') {
      value = b.finish === null ? b.score : 10000000 - b.finish
      text = b.finish === null ? `${(b.score / 10).toFixed(1)}%` : `${(b.finish / 1000).toFixed(3)}초`
      fraction = b.score / 1000
    } else if (g.mode === 'duel') {
      value = b.alive ? 100000 : round(b.out)
      text = b.alive ? (b.weapon?`${({dagger:'단검',hammer:'해머',lance:'창',boomerang:'부메랑'})[b.weapon]} 보유`:'생존') : '탈락'; fraction = b.alive?1:0
    } else if (g.mode === 'ring') {
      text = `${value}개 파괴`; fraction = value / RING.count
    } else if (g.mode === 'survival' || g.mode === 'tag' || g.mode === 'stack') {
      value = b.alive ? 10000000 : b.out
      text = b.alive ? (g.mode==='tag'&&g.time>0&&g.tag.holder===b.id&&!g.done?'폭탄 보유':'생존') : `${(b.out / 1000).toFixed(2)}초`
      fraction = b.alive ? 1 : b.out / 1000 / g.duration
    }
    return {id: b.id, value, text, fraction}
  }).sort((a, b) => b.value - a.value)
  rows.forEach((row, i) => { row.rank = i && row.value === rows[i - 1].value ? rows[i - 1].rank : i + 1 })
  return rows
}
export function frame(g) {
  let ringState={}
  if(g.mode==='ring'){
    const spawned=Array.from({length:RING.count},(_,i)=>i).filter(i=>ringArrival(i,g.duration)<=g.time)
    ringState={rings:spawned.slice(g.brokenRings).map(i=>ringLayer(i,g.time,g.duration)),incomingRings:RING.count-spawned.length}
  }
  return {time: round(g.time), duration: g.duration, margin: round(g.margin), tiles: g.tiles, tileGrid: g.tileGrid, pegs: g.pegs, items: g.items,
    ...ringState, ...(g.stack?{stack:stackFrame(g)}:{}), ...(g.tag?{tag:{holder:g.time>0?g.tag.holder:null,remaining:g.tag.deadline===null?null:round(Math.max(0,g.tag.deadline-g.time)),resetting:g.tag.dealAt!==null}}:{}), ...(g.mode==='duel'?{duel:duelFrame(g)}:{}), hazard: g.hazard, ranking: ranking(g), balls: g.balls.map(b => ({id: b.id, slot: b.slot, x: round(b.x), y: round(b.y),
      ...(g.mode==='duel'?{blade:b.blade,weapon:b.weapon,charged:b.chargedUntil>g.time}:{}), r: b.r, alive: b.alive, finish: b.finish, effect: b.effectUntil > g.time ? b.effect : null, boost: b.boost > g.time}))}
}
