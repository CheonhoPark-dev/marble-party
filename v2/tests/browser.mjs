// Optional acceptance fixture. Browser drivers and Chromium are supplied externally.
import assert from 'node:assert/strict'
import {mkdir} from 'node:fs/promises'
import path from 'node:path'
import {createRequire} from 'node:module'
import jsQR from 'jsqr'
import {startServer} from '../server.mjs'
const local=path.resolve('.local'),evidence=path.join(local,'evidence')
await mkdir(evidence,{recursive:true});await mkdir(path.join(local,'tmp'),{recursive:true})
process.env.TMPDIR=path.join(local,'tmp')
const require=createRequire(import.meta.url)
const {chromium}=require(process.env.PLAYWRIGHT_MODULE??'/home/cheonho/company-training-qr/node_modules/playwright')
const app=await startServer({host:'127.0.0.1',port:0,countdown:1200,duration:5}),base=`http://127.0.0.1:${app.port}`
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
  const host=await page(1365,900),phone=await page(320,700,true),two=await page(390,800,true)
  const includes=(p,id,text)=>p.waitForFunction(([id,text])=>document.getElementById(id).textContent.includes(text),[id,text])
  const shot=(p,name)=>p.screenshot({path:path.join(evidence,name+'.png'),fullPage:true})
  const fits=async p=>assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'horizontal overflow')
  await host.goto(base);await shot(host,'home');await host.locator('#create').click();await host.locator('#qr').waitFor();await host.locator('#start').click();await includes(host,'notice','2명')
  const code=await host.locator('#code').innerText(),link=await host.locator('#join-url').getAttribute('href');assert.equal(link,`${base}/?room=${code}`)
  await host.locator('#qr-enlarge').click();await host.locator('#large-qr').waitFor();assert.equal(await host.locator('#large-code').innerText(),code);await host.locator('#qr-dialog button').click()
  const pixels=await host.locator('#qr').evaluate(async img=>{await img.decode();const c=document.createElement('canvas');c.width=c.height=320;const ctx=c.getContext('2d');ctx.drawImage(img,0,0);return Array.from(ctx.getImageData(0,0,320,320).data)})
  const qr=jsQR(Uint8ClampedArray.from(pixels),320,320);assert.equal(qr.data,link);console.log('Decoded QR matches public join URL; host start requires two connected seats.')
  await phone.goto(qr.data);await phone.locator('[name=name]').waitFor();await fits(phone);await shot(phone,'phone-join');await phone.locator('[name=name]').fill('<라임>');await phone.locator('#join-form button').tap();await phone.locator('#position').waitFor();assert.equal(await phone.locator('#my-color').evaluate(el=>el.tagName),'CANVAS');assert.ok(await phone.locator('#my-color').evaluate(el=>{const pixels=el.getContext('2d').getImageData(0,0,el.width,el.height).data;return pixels.some((x,i)=>i%4===3&&x>220)}))
  await two.goto(base);await two.locator('#enter-code').tap();await two.locator('[name=code]').fill(code.toLowerCase());await two.locator('[name=name]').fill('로즈');await two.locator('#join-form button').tap();await includes(host,'count','2명 연결');await fits(host);await fits(phone)
  await phone.locator('#phone-board').waitFor();const startX=await phone.evaluate(()=>audit.state.layout.balls[0].x)
  await phone.locator('[data-key=ArrowRight]').tap();await includes(phone,'position','가로 4');assert.ok(await phone.evaluate(()=>audit.state.layout.balls[0].x)>startX);await phone.locator('[data-key=ArrowRight]').tap();await includes(phone,'player-status','다른 구슬')
  await phone.keyboard.press('ArrowLeft');await includes(phone,'position','가로 3');await phone.keyboard.press('ArrowUp');await phone.keyboard.press('ArrowUp');await includes(phone,'position','세로 1');await phone.keyboard.press('ArrowUp');await includes(phone,'player-status','끝')
  await shot(phone,'phone-320');await shot(host,'host-lobby');assert.equal(await host.locator('#ranking .row').count(),2)
  assert.ok(await phone.locator('#cheer-panel').isHidden())
  await phone.reload();await includes(phone,'position','세로 1');await host.reload();await includes(host,'count','2명 연결');assert.equal(await host.locator('#ranking .row').count(),2)
  await host.setViewportSize({width:320,height:700});await fits(host);await host.setViewportSize({width:1365,height:900})
  const phoneURL=phone.url(),origin=await phone.evaluate(()=>performance.timeOrigin)
  for(const [i,mode] of ['territory','race','survival','ring','duel','tag','stack','random'].entries()){
    await host.locator(mode==='random'?'#random':`[data-mode=${mode}]`).click()
    if(mode!=='random')await host.waitForFunction(m=>document.querySelector(`[data-mode="${m}"]`).getAttribute('aria-pressed')==='true',mode)
    if(mode==='duel'){
      for(const weapon of ['hammer','lance','boomerang']){
        await host.locator(`[data-weapon=${weapon}]`).click()
        await host.locator(`[data-weapon=${weapon}][aria-pressed=true]`).waitFor()
        await phone.waitForFunction(w=>audit.state.layout?.duel?.weapon===w,weapon)
      }
    }
    await host.locator('#start').click();await includes(host,'phase','출발 준비');
    if(mode==='duel'){
      assert.equal(await host.evaluate(()=>audit.state.layout.duel.weapon),'boomerang')
      assert.ok(await host.locator('#duel-weapons').isHidden())
    }
    await includes(phone,'player-status','잠겼');assert.ok(await phone.locator('[data-key=ArrowRight]').isDisabled());assert.ok(await phone.locator('.dpad').isHidden());if(i===0){assert.ok(await phone.locator('#phone-board').isVisible());assert.deepEqual(await host.evaluate(()=>audit.state.layout),await phone.evaluate(()=>audit.state.layout));await shot(host,'countdown');await shot(phone,'phone-watch')}await includes(host,'phase','경기 중')
    if(i===0){await phone.evaluate(()=>window.audit.sockets.at(-1).close());await phone.waitForFunction(()=>window.audit.sockets.length>=2&&document.querySelector('#connection').textContent==='연결됨');await includes(phone,'position','세로 1')}
    if(i===0){await includes(phone,'live-rank','칸');await includes(phone,'live-rank','생존 중')}
    await host.waitForFunction(()=>document.querySelector('#ranking .row .bar'))
    await host.waitForFunction(n=>window.audit.frame?.round===n && window.audit.frame.time>=1.75,i+1)
    await shot(host,`game-${mode}`);const actual=await host.locator('#mode-title').innerText();assert.ok(['컬러 점령전','장애물 레이스','자동 생존전','회전 링 탈출','네온 무기 난투','시한폭탄 술래잡기','낙하 블록 생존전'].includes(actual))
    await includes(host,'phase','경기 종료');await includes(phone,'player-status','위');assert.ok(await host.locator('#overlay-value').innerText());assert.ok(await host.locator('#overlay').evaluate(el=>el.parentElement.classList.contains('arena-column')));assert.ok(await host.locator('#ranking .row[data-rank="1"]').count());assert.equal(await host.locator('#ranking .row').count(),2)
    if(i===0){
      await includes(phone,'live-rank','경기 종료')
      assert.equal(await phone.locator('#cheer-targets [aria-pressed=true]').innerText(),'<라임>')
      await phone.locator('#cheer-targets button').filter({hasText:'로즈'}).tap()
      await host.setViewportSize({width:320,height:700})
      await phone.locator('[data-cheer="🔥"]').tap()
      assert.equal(await phone.locator('#cheer-buttons button:disabled').count(),4)
      await includes(host,'cheer-feed','<라임> → 로즈 🔥');await includes(phone,'player-status','🔥')
      await fits(host);await fits(phone);await fits(two)
      await host.setViewportSize({width:390,height:800});await fits(host)
      await phone.waitForFunction(()=>document.querySelectorAll('#cheer-buttons button:enabled').length===4)
      await host.waitForFunction(()=>!document.querySelector('#cheer-feed').childElementCount)
      await two.locator('[data-cheer="👏"]').tap();await includes(host,'cheer-feed','로즈 👏')
      await host.setViewportSize({width:1365,height:900})
    }
    if(i===0){await shot(host,'result');await host.locator('#mute').click();assert.equal(await host.locator('#mute').getAttribute('aria-pressed'),'true');await host.locator('#mute').click();await host.locator('#volume').fill('36');await includes(host,'volume-label','36%')}
    await host.locator('#next').click();await includes(host,'phase','시작 대기');await phone.waitForFunction(()=>!document.querySelector('[data-key=ArrowRight]').disabled);assert.equal(phone.url(),phoneURL);assert.equal(await phone.evaluate(()=>performance.timeOrigin),origin)
    assert.ok(await phone.locator('#cheer-panel').isHidden());assert.equal(await host.locator('#cheer-feed > *').count(),0)
    console.log(`Round ${i+1}: ${actual} (${mode}), placement lock → results → same-room lobby; phone document retained.`)
  }
  const peak=await host.evaluate(()=>audit.peak);assert.ok(peak>.001,`Missing synthesized signal: ${peak}`);console.log(`Measured host Web Audio peak: ${peak.toFixed(3)}`)
  assert.ok(await host.evaluate(()=>audit.notes>0));assert.equal(await phone.evaluate(()=>audit.contexts),0);assert.equal(await two.evaluate(()=>audit.contexts),0)
  assert.deepEqual(errors,[]);assert.deepEqual(external,[]);console.log('Host synthesized audio, silent phones, real socket reconnect, host/player refresh, 320px and desktop verified. Screenshots in .local/evidence/.')
}finally{await browser?.close();await app.close()}
