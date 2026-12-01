import http from 'node:http'
import { randomBytes, randomInt } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'
import QRCode from 'qrcode'
import { WebSocket, WebSocketServer } from 'ws'
import { COLORS, DURATIONS, MODES, createRound, moveSeat, step, frame, ranking } from './engine.mjs'

import {CUP_MODES, createCup, settleCup, cupState} from './cup.mjs'
import {DUEL_WEAPONS} from './duel.mjs'

const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
const cheerEmojis = new Set(['🔥', '👏', '⚡', '😱'])
const codePattern = /^[A-HJ-NP-Z2-9]{6}$/
const secret = () => randomBytes(32).toString('base64url')
const assets = new Map(Object.entries({'/': ['index.html', 'text/html'], '/style.css': ['style.css', 'text/css'],
  '/app.js': ['app.js', 'text/javascript'], '/board.js': ['board.js', 'text/javascript'], '/audio.js': ['audio.js', 'text/javascript']}))
const starts = [[2,2],[4,2],[1,1],[5,3],[1,3],[5,1],[3,0],[3,4],[0,2],[6,2],[2,4],[4,0]]
const segmenter = new Intl.Segmenter('ko', {granularity: 'grapheme'})
const fail = (status, message) => Object.assign(new Error(message), {status})
function numberOption(value, min, max, label) {
  const n = Number(value)
  if (!Number.isFinite(n) || n < min || n > max) throw new Error(`Invalid ${label}`)
  return n
}
function cleanName(name) {
  if (typeof name !== 'string' || /[\p{Cc}\p{Zl}\p{Zp}\u202a-\u202e\u2066-\u2069]/u.test(name)) throw fail(400, '닉네임에 사용할 수 없는 문자가 있어요.')
  const result = name.normalize('NFC').trim()
  if (!result || !/[^\s\p{Cf}]/u.test(result) || result.length > 100 || [...segmenter.segment(result)].length > 12) throw fail(400, '닉네임은 1~12자로 입력해 주세요.')
  return result
}
function parseOrigin(value) {
  const url = new URL(value)
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.href !== `${url.origin}/`) throw new Error('PUBLIC_ORIGIN must be an HTTP(S) origin')
  return url.origin
}
async function readBody(req) {
  if (req.headers['content-type']?.split(';')[0] !== 'application/json') throw fail(415, 'JSON 요청이 필요해요.')
  let size = 0, parts = []
  for await (const part of req.iterator({destroyOnReturn: false})) {
    size += part.length
    if (size > 2048) throw fail(413, '요청이 너무 커요.')
    parts.push(part)
  }
  try {
    const body = JSON.parse(Buffer.concat(parts).toString())
    if (body && typeof body === 'object' && !Array.isArray(body)) return body
  } catch {}
  throw fail(400, '요청 형식을 확인해 주세요.')
}
const send = (ws, data) => {
  if (ws?.readyState !== WebSocket.OPEN) return
  if (ws.bufferedAmount > 256 * 1024) { ws.terminate(); return }
  ws.send(JSON.stringify(data))
}
export async function startServer(options = {}) {
  const host = options.host ?? process.env.HOST ?? '127.0.0.1'
  const port = numberOption(options.port ?? process.env.PORT ?? 3000, 0, 65535, 'PORT')
  const configured = options.publicOrigin ?? process.env.PUBLIC_ORIGIN
  const publicOrigin = configured ? parseOrigin(configured) : null
  const durationOpt = options.duration ?? process.env.TEST_ROUND_SECONDS
  const duration = durationOpt == null ? null : numberOption(durationOpt, .2, 180, 'TEST_ROUND_SECONDS')
  const countdown = numberOption(options.countdown ?? process.env.TEST_COUNTDOWN_MS ?? 3000, 100, 10000, 'TEST_COUNTDOWN_MS')
  const grace = options.grace ?? 120000, idle = options.idle ?? 90 * 60000
  const rooms = new Map(), wss = new WebSocketServer({noServer: true, maxPayload: 2048, perMessageDeflate: false})
  const staticFiles = new Map(await Promise.all([...assets].map(async ([path, [file, type]]) =>
    [path, {type, bytes: await readFile(new URL(`./public/${file}`, import.meta.url))}])))
  function origin(req) {
    if (publicOrigin) return publicOrigin
    const authority = req.headers.host || ''
    if (!/^(?:[a-z\d.-]+|\[[\da-f:]+\])(?::\d{1,5})?$/i.test(authority)) throw fail(400, '접속 주소를 확인해 주세요.')
    return parseOrigin(`http://${authority}`)
  }
  function requireOrigin(req) {
    if (req.headers.origin && req.headers.origin !== origin(req)) throw fail(403, '같은 주소에서 다시 접속해 주세요.')
  }
  const entrantsFor=r=>r.cup?.roster?r.seats.filter(s=>r.cup.roster.includes(s.id)):r.seats.filter(s=>s.ws)
  function state(r) {
    const ready = r.phase === 'lobby' ? entrantsFor(r) : []
    const opening = r.phase === 'countdown' ? r.game : ready.length >= 2
      ? createRound(r.mode, ready, {duration: duration ?? DURATIONS[r.mode], random: () => .5, duelWeapon:r.duelWeapon}) : null
    const layout = opening ? {...frame(opening), events: []} : null
    return {type: 'state', code: r.code, phase: r.phase, mode: r.mode, duelWeapon:r.duelWeapon, round: r.round, joinUrl: r.joinUrl,
      layout, cup:cupState(r.cup), now: Date.now(), startsAt: r.startsAt, duration: r.game?.duration ?? duration ?? DURATIONS[r.mode],
      players: r.seats.map(s => ({id: s.id, slot: s.slot, name: s.name, color: COLORS[s.slot], x: s.x, y: s.y, online: !!s.ws})),
      entrants: r.game?.balls.map(b => b.id) ?? [], result: r.phase === 'finished' ? ranking(r.game) : null}
  }
  function broadcast(r, data = state(r)) {
    send(r.host.ws, data)
    for (const seat of r.seats) send(seat.ws, data)
  }
  function sendLive(r, now) {
    const g = r.game
    const data = {type: 'live', round: r.round, time: Math.round(g.time * 100) / 100, duration: g.duration,
      ranking: ranking(g), alive: g.balls.filter(b => b.alive).map(b => b.id)}
    for (const seat of r.seats) send(seat.ws, data)
    r.lastLive = now
  }
  function addRoom(base) {
    if (rooms.size >= 128) throw fail(503, '경기장이 가득 찼어요. 잠시 후 다시 시도해 주세요.')
    let code
    do { code = Array.from({length: 6}, () => ALPHABET[randomInt(ALPHABET.length)]).join('') } while (rooms.has(code))
    const now = Date.now()
    const r = {code, host: {token: secret(), ws: null}, seats: [], phase: 'lobby', mode: 'territory', duelWeapon:'dagger', round: 1,
      game: null, cup:null, startsAt: null, lastAction: now, joinUrl: `${base}/?room=${code}`, lastFrame: 0}
    rooms.set(code, r)
    return r
  }
  const server = http.createServer({requestTimeout: 10000, headersTimeout: 10000, maxHeaderSize: 8192}, async (req, res) => {
    const json = (status, value) => { res.writeHead(status, {'Content-Type': 'application/json; charset=utf-8'}); res.end(JSON.stringify(value)) }
    res.setHeader('Cache-Control', 'no-store')
    res.setHeader('Referrer-Policy', 'no-referrer')
    res.setHeader('X-Content-Type-Options', 'nosniff')
    res.setHeader('Content-Security-Policy', "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'")
    try {
      const path = req.url.split('?')[0], asset = staticFiles.get(path)
      if (req.method === 'GET' && asset) { res.writeHead(200, {'Content-Type': `${asset.type}; charset=utf-8`}); res.end(asset.bytes); return }
      if (req.method === 'POST' && path === '/api/rooms') {
        requireOrigin(req)
        await readBody(req)
        const r = addRoom(origin(req))
        return json(201, {code: r.code, role: 'host', token: r.host.token, joinUrl: r.joinUrl})
      }
      const match = /^\/api\/rooms\/([A-HJ-NP-Z2-9]{6})\/(join|qr\.png)$/.exec(path)
      const r = match && rooms.get(match[1])
      if (!r) throw fail(404, '방을 찾을 수 없어요. 큰 화면의 방 코드를 확인해 주세요.')
      if (req.method === 'GET' && match[2] === 'qr.png') {
        r.qr ??= QRCode.toBuffer(r.joinUrl, {width: 320, margin: 4, errorCorrectionLevel: 'M'})
        const png = await r.qr
        res.writeHead(200, {'Content-Type': 'image/png'}); res.end(png); return
      }
      if (req.method === 'POST' && match[2] === 'join') {
        requireOrigin(req)
        const name = cleanName((await readBody(req)).name)
        if (!rooms.has(r.code)) throw fail(404, '방이 만료됐어요.')
        if (r.cup?.roster) throw fail(409, '마블컵 참가 명단이 잠겼어요. 다음 컵에서 참가해 주세요.')
        if (r.phase !== 'lobby') throw fail(409, '경기가 진행 중이에요. 다음 라운드 대기실에서 참가해 주세요.')
        if (r.seats.length >= 12) throw fail(409, '참가석 12개가 모두 찼어요.')
        const slot = COLORS.findIndex((_, i) => !r.seats.some(s => s.slot === i))
        const cells = [...starts, ...Array.from({length: 35}, (_, i) => [i % 7, Math.floor(i / 7)])]
        const [x, y] = cells.find(([x,y]) => !r.seats.some(s => s.x === x && s.y === y))
        const s = {id: randomBytes(8).toString('hex'), token: secret(), name, slot, x, y, ws: null, away: Date.now()}
        r.seats.push(s); r.lastAction = Date.now(); broadcast(r)
        return json(201, {role: 'player', token: s.token, id: s.id, code: r.code})
      }
      throw fail(405, '요청 방식을 확인해 주세요.')
    } catch (err) {
      if (err.status === 413) { res.setHeader('Connection', 'close'); req.resume() }
      json(err.status ?? 500, {error: err.status ? err.message : '경기장을 준비하지 못했어요. 다시 시도해 주세요.'})
    }
  })
  server.setTimeout(15000)
  server.on('upgrade', (req, socket, head) => {
    try {
      if (req.url !== '/socket' || wss.clients.size >= 1800) throw Error()
      requireOrigin(req)
      wss.handleUpgrade(req, socket, head, ws => wss.emit('connection', ws))
    } catch { socket.destroy() }
  })
  wss.on('connection', ws => {
    let r, owner, count = 0, windowStart = Date.now()
    ws.pongAt = Date.now()
    const deadline = setTimeout(() => { if (!owner) ws.close(4001, 'auth timeout') }, 5000)
    ws.on('pong', () => { ws.pongAt = Date.now() })
    ws.on('error', () => ws.terminate())
    const notice = (message, ok = false, reason) => send(ws, {type: 'notice', message, ok, reason})
    ws.on('message', (raw, binary) => {
      if (Date.now() - windowStart >= 1000) { windowStart = Date.now(); count = 0 }
      if (++count > 35) return ws.close(1008, 'rate limit')
      let m
      try { m = JSON.parse(raw) } catch { return ws.close(1007, 'invalid json') }
      if (binary || !m || typeof m !== 'object' || Array.isArray(m)) return ws.close(1003, 'invalid message')
      if (!owner) {
        if (m.type !== 'auth' || typeof m.code !== 'string' || !codePattern.test(m.code) || typeof m.token !== 'string' || m.token.length !== 43) return ws.close(4003, 'invalid session')
        r = rooms.get(m.code)
        owner = r && [r.host, ...r.seats].find(s => s.token === m.token)
        if (!owner) return ws.close(4003, 'invalid session')
        clearTimeout(deadline)
        const old = owner.ws
        owner.ws = ws; old?.close(4002, 'session opened elsewhere')
        send(ws, {type: 'ready', role: owner === r.host ? 'host' : 'player', id: owner.id})
        broadcast(r)
        if (r.game && owner === r.host) send(ws, {type: 'frame', round: r.round, ...frame(r.game), events: []})
        if (r.phase === 'running' && owner !== r.host) sendLive(r, Date.now())
        return
      }
      if (owner.ws !== ws) return
      if (m.type === 'cheer' && owner !== r.host) {
        if (!cheerEmojis.has(m.emoji)) return notice('사용할 수 없는 응원이에요.')
        if (r.phase === 'lobby') return notice('경기가 시작되면 응원할 수 있어요.')
        const targetId = m.targetId == null || m.targetId === '' ? owner.id : m.targetId
        if (typeof targetId !== 'string' || !(r.game?.balls.some(b => b.id === targetId) || r.seats.some(s => s.id === targetId))) return notice('응원할 구슬을 찾을 수 없어요.')
        const now = Date.now()
        if (now - (owner.lastCheerAt ?? 0) < 1200) return notice('잠시 후 다시 응원할 수 있어요.')
        owner.lastCheerAt = now; r.lastAction = now
        broadcast(r, {type: 'cheer', id: owner.id, targetId, emoji: m.emoji, at: now})
        return
      }
      if (m.type === 'move' && owner !== r.host) {
        if (r.phase !== 'lobby') return notice('출발 위치가 잠겼어요. 큰 화면을 봐주세요.')
        if(r.cup?.roster&&!r.cup.roster.includes(owner.id))return notice('이번 마블컵은 큰 화면에서 관전해 주세요.')
        const err = moveSeat(r.cup?.roster?entrantsFor(r):r.seats, owner, m.key)
        if (err) return notice(err)
        r.lastAction = Date.now(); broadcast(r); notice('출발 위치를 옮겼어요.', true); return
      }
      if (owner !== r.host) return notice('진행자만 경기를 제어할 수 있어요.')
      if (m.type === 'next' && r.phase === 'finished') {
        r.round++; r.phase = 'lobby'; r.game = null; r.startsAt = null
        if(r.cup){
          if(r.cup.index===CUP_MODES.length-1){r.mode=r.cup.previousMode;r.cup=null}
          else r.mode=CUP_MODES[++r.cup.index]
        }
      } else if(m.type==='cup'&&typeof m.enabled==='boolean'&&r.phase==='lobby'&&!r.cup?.roster){
        if(m.enabled&&!r.cup){r.cup=createCup(r.mode);r.mode=CUP_MODES[0]}
        if(!m.enabled&&r.cup){r.mode=r.cup.previousMode;r.cup=null}
      } else if (m.type === 'select' && r.phase === 'lobby' && !r.cup && (MODES.includes(m.mode) || m.mode === 'random')) {
        r.mode = m.mode === 'random' ? MODES[randomInt(MODES.length)] : m.mode
      } else if (m.type === 'duel-weapon' && r.phase === 'lobby' && r.mode === 'duel' && DUEL_WEAPONS.includes(m.weapon)) {
        r.duelWeapon = m.weapon
      } else if (m.type === 'start' && r.phase === 'lobby') {
        const entrants = entrantsFor(r)
        if (entrants.length < 2) return notice('연결된 참가자가 2명 필요해요. QR이나 방 코드를 공유해 주세요.', false, 'quorum')
        if(r.cup&&!r.cup.roster)r.cup.roster=entrants.map(s=>s.id)
        r.game = createRound(r.mode, entrants, {duration: duration ?? DURATIONS[r.mode], duelWeapon:r.duelWeapon})
        r.phase = 'countdown'; r.startsAt = Date.now() + countdown
      } else return notice('현재 단계에서 사용할 수 없는 동작이에요. 대기실을 확인해 주세요.')
      r.lastAction = Date.now(); broadcast(r)
      if (m.type === 'start') send(ws, {type: 'frame', ...frame(r.game), events: []})
    })
    ws.on('close', () => {
      clearTimeout(deadline)
      if (owner?.ws === ws) { owner.ws = null; owner.away = Date.now(); broadcast(r) }
    })
  })
  let lastSweep = 0, lastPing = Date.now()
  const ticker = setInterval(() => {
    const now = Date.now(), sweep = now - lastSweep >= 1000
    if (sweep) lastSweep = now
    if (now - lastPing >= 15000) {
      for (const ws of wss.clients) { if (now - ws.pongAt > 45000) ws.terminate(); else if (ws.readyState === WebSocket.OPEN) ws.ping() }
      lastPing = now
    }
    for (const r of rooms.values()) {
      if (sweep && now - r.lastAction > idle) {
        rooms.delete(r.code)
        for (const s of [r.host, ...r.seats]) s.ws?.close(4004, 'room expired')
        continue
      }
      if (sweep && r.phase === 'lobby' && !r.cup?.roster) {
        const seats = r.seats.filter(s => s.ws || now - s.away < grace)
        if (seats.length !== r.seats.length) { r.seats = seats; broadcast(r) }
      }
      if (r.phase === 'countdown' && now >= r.startsAt) { r.phase = 'running'; broadcast(r); sendLive(r, now) }
      if (r.phase !== 'running') continue
      const g = r.game, elapsed = (now - r.startsAt) / 1000
      for (let i = 0; i < 12 && g.time + 1 / 30 <= elapsed && !g.done; i++) step(g, 1 / 30)
      if (now - r.lastLive >= 400) sendLive(r, now)
      if (g.done || now - r.lastFrame >= 75) {
        if (r.host.ws) send(r.host.ws, {type: 'frame', round: r.round, ...frame(g), events: g.events})
        g.events.length = 0; r.lastFrame = now
      }
      if (g.done) { if(r.cup)settleCup(r.cup,ranking(g)); r.phase = 'finished'; r.lastAction=now; broadcast(r) }
    }
  }, 25)
  try { await new Promise((resolve, reject) => { server.once('error', reject); server.listen(port, host, resolve) }) }
  catch (err) { clearInterval(ticker); throw err }
  return {server, port: server.address().port, close: async () => {
    clearInterval(ticker)
    for (const ws of wss.clients) ws.terminate()
    wss.close()
    const closed = new Promise(resolve => server.close(resolve))
    server.closeAllConnections(); await closed
  }}
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const app = await startServer()
  console.log(`Marble Party listening on ${app.server.address().address}:${app.port}`)
}
