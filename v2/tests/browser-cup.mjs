// Optional acceptance fixture. Browser drivers and Chromium are supplied externally.
import assert from 'node:assert/strict'
import {mkdir} from 'node:fs/promises'
import path from 'node:path'
import {createRequire} from 'node:module'
import jsQR from 'jsqr'
import {startServer} from '../server.mjs'
const local=path.resolve('.local','cup-qa'),evidence=path.join(local,'evidence')
await mkdir(evidence,{recursive:true});await mkdir(path.join(local,'tmp'),{recursive:true})
process.env.TMPDIR=path.join(local,'tmp')
const require=createRequire(import.meta.url)
const {chromium}=require(process.env.PLAYWRIGHT_MODULE??'/home/cheonho/company-training-qr/node_modules/playwright')
const app=await startServer({host:'127.0.0.1',port:0,countdown:3000}),base=`http://127.0.0.1:${app.port}`
let browser
const errors=[],external=[]
try{
  browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH??'/home/cheonho/.cache/ms-playwright/chromium-1254/chrome-linux64/chrome',headless:true,
    env:{...process.env,XDG_CONFIG_HOME:path.join(local,'browser-config'),XDG_CACHE_HOME:path.join(local,'browser-cache')},
    args:['--disable-background-networking','--no-proxy-server','--disable-dev-shm-usage','--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1']})
  async function page(width,height,touch=false){const ctx=await browser.newContext({viewport:{width,height},hasTouch:touch,isMobile:touch,deviceScaleFactor:1,reducedMotion:touch?'reduce':'no-preference',locale:'ko-KR'});
    await ctx.route('**/*',route=>{const url=route.request().url();if(new URL(url).origin!==base){external.push(url);return route.abort()}return route.continue()})
    await ctx.addInitScript(()=>{
      window.audit={contexts:0,notes:0,peak:0,sockets:[]}
      const Original=window.AudioContext
      window.AudioContext=class extends Original{constructor(...args){super(...args);window.audit.contexts++}
        createDynamicsCompressor(){
          const compressor=super.createDynamicsCompressor(), analyser=this.createAnalyser()
          compressor.connect(analyser)
          const samples=new Float32Array(analyser.fftSize)
          const measure=()=>{analyser.getFloatTimeDomainData(samples);for(const v of samples)window.audit.peak=Math.max(window.audit.peak,Math.abs(v));requestAnimationFrame(measure)}
          requestAnimationFrame(measure);return compressor
        }
        createOscillator(){window.audit.notes++;return super.createOscillator()}}
      const WS=window.WebSocket;window.WebSocket=class extends WS{constructor(...args){super(...args);window.audit.sockets.push(this)
        this.addEventListener('message',e=>{const m=JSON.parse(e.data);if(m.type==='frame')window.audit.frame=m;if(m.type==='state')window.audit.state=m})}}
    });const p=await ctx.newPage();p.on('pageerror',e=>errors.push(e.message));p.setDefaultTimeout(6000);return p}
  const host=await page(1365,1024),phone=await page(320,700,true),two=await page(390,800,true)
  const includes=(p,id,text)=>p.waitForFunction(([id,text])=>document.getElementById(id).textContent.includes(text),[id,text])
  const shot=(p,name)=>p.screenshot({path:path.join(evidence,name+'.png'),fullPage:true})
  const fits=async p=>assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'horizontal overflow')
  await host.goto(base);await host.locator('#create').click();await host.locator('#qr').waitFor();
  const code=await host.locator('#code').innerText(),link=await host.locator('#join-url').getAttribute('href')
  const pixels=await host.locator('#qr').evaluate(async img=>{await img.decode();const c=document.createElement('canvas');c.width=c.height=320;const ctx=c.getContext('2d');ctx.drawImage(img,0,0);return Array.from(ctx.getImageData(0,0,320,320).data)})
  assert.equal(jsQR(Uint8ClampedArray.from(pixels),320,320).data,link)
  const entrants=[phone,two];for(let i=2;i<8;i++)entrants.push(await page(390,760,true))
  for(const [i,p] of entrants.entries()){await p.goto(link);await p.locator('[name=name]').fill(['라임','로즈','블루','앰버','민트','바이올렛','골드','코랄'][i]);await p.locator('#join-form button').tap();await p.locator('#position').waitFor()}
  await includes(host,'count','8명 연결');await host.locator('#cup-toggle').click();await includes(host,'cup-title','1/3');await fits(host);await fits(phone)
  const go=async text=>host.waitForFunction(text=>document.querySelector('#phase').textContent.includes(text),text,{timeout:70000})
  const me=await phone.evaluate(code=>JSON.parse(sessionStorage.getItem(`marble.v2.player.${code}`)).id,code)
  for(const [i,mode] of ['race','duel','territory'].entries()){
    await host.waitForFunction(mode=>audit.state.mode===mode,mode);await host.locator('#start').click();await go('출발 준비');await includes(phone,'player-status','잠겼');await go('경기 중');await go('경기 종료');await includes(phone,'player-status',i===2?'최종':'종합');
    assert.equal(await host.locator('#cup-standings .cup-row').count(),8);assert.ok(await host.locator('#cup-event-winner').isVisible());
    const state=await host.evaluate(()=>audit.state);assert.equal(state.cup.standings.reduce((sum,row)=>sum+row.total,0),28*(i+1));
    console.log(mode,state.cup.standings.map(({id,total,rank,eventRank})=>[state.players.find(p=>p.id===id).name,total,rank,eventRank]));
    if(i===2){assert.ok(await host.locator('#cup-champion').isVisible());await host.locator('#cup-panel').screenshot({path:path.join(evidence,'marble-cup-final.png')});await host.setViewportSize({width:320,height:780});await fits(host);await host.setViewportSize({width:1365,height:1024})}
    if(i===0){await host.locator('#cup-panel').screenshot({path:path.join(evidence,'marble-cup-round1.png')});await phone.reload();await includes(phone,'player-status','종합');const row=await phone.evaluate(id=>audit.state.cup.standings.find(row=>row.id===id),me);assert.deepEqual(row,state.cup.standings.find(row=>row.id===me))}
    await host.locator('#next').click();await go('시작 대기');
    if(i<2){const response=await host.request.post(`${base}/api/rooms/${code}/join`,{data:{name:'늦은 참가'}});assert.equal(response.status(),409)}
  }
  assert.equal(await host.evaluate(()=>audit.state.cup),null);assert.deepEqual(errors,[]);assert.deepEqual(external,[]);console.log('8-browser cup, production round durations, QR decode, roster lock, reload, total points and return to lobby verified')
}finally{await browser?.close();await app.close()}
