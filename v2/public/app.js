import {arena,EFFECTS,paintMarbleIcon} from './board.js'
import {ArcadeAudio} from './audio.js'
const $=id=>document.getElementById(id), all=s=>[...document.querySelectorAll(s)]
const modes={duel:['네온 무기 난투','빈손으로 출발해 벽에 튕겨요. 굴러가는 길에 무기가 있으면 주워요.'],ring:['회전 링 탈출','바깥에서 새 링이 조여 와요. 틈이 맞는 순간 연달아 부숴 보세요.'],territory:['컬러 점령전','다른 색 벽에 튕겨 한 칸씩 점령해요. 아이템으로 여러 칸을 빼앗고, 가장 넓은 영역을 차지하면 승리!'],race:['장애물 레이스','핀을 튕겨 결승선으로! 먼저 도착하거나, 시간 안에 가장 멀리 가면 승리해요.'],survival:['자동 생존전','빗금이 켜진 위험 지대를 피하세요. 마지막까지 살아남은 구슬이 승리해요.']}
const captions={duel:'벽에 튕겨 무기 획득 · 경기장은 점점 좁아져요',ring:'민트색 끝점 사이의 틈을 통과하면 링 파괴',territory:'ϟ 가속　＋ 대형화　▦ 주변 점령',race:'체크 무늬 결승선까지 · 진행 방향 →',survival:'노란 빗금은 예고 · 분홍 빗금은 탈락 구역'}
const scoring={duel:'빈손에 하트 5개로 시작해요. 26초가 끝나면 생존자 가운데 남은 하트가 가장 많은 구슬이 이겨요.',ring:'처음 16개에 바깥에서 8개가 더 들어와요. 24초 안에 가장 많이 부순 구슬이 이겨요.',territory:'모두 똑같은 크기와 모양의 직사각형에서 시작해요. 종료 시 점령한 칸 수가 같으면 공동 순위예요.',race:'완주자는 결승선을 통과한 시간순, 미완주자는 최장 진행률순이에요. 기록이 같으면 공동 순위예요.',survival:'마지막 생존자가 승리해요. 제한 시간에 살아 있으면 모두 공동 우승! 탈락자는 생존 시간순이에요.'}
const phases={lobby:'시작 대기',countdown:'출발 준비',running:'경기 중',finished:'경기 종료'}
const form=$('join-form'), codeInput=form.elements.code, nameInput=form.elements.name
const keys=new Set(all('[data-key]').map(b=>b.dataset.key)), board=arena($('board')), phoneBoard=arena($('phone-board'))
let audio,session,ws,room,latest,connected=false,attempts=0,retryTimer,authTimer,stableTimer,noticeTimer
let clockOffset=0,lastCount='',feedback='',view,rankSignature='',phoneMapSignature='',lastItem=null,breakers=[],needsPlayers=false
const codePattern=/^[A-HJ-NP-Z2-9]{6}$/
function read(key){try{return JSON.parse(sessionStorage.getItem(key))}catch{return null}}
function save(key,data){try{sessionStorage.setItem(key,JSON.stringify(data))}catch{}}
function forget(key){try{sessionStorage.removeItem(key)}catch{}}
function show(id){for(const s of ['home','join','host','phone','restore'])$(s).hidden=s!==id;view=id}
function clearNotice(){needsPlayers=false;clearTimeout(noticeTimer);$('notice-wrap').hidden=true;$('retry').hidden=$('reset-session').hidden=true}
function notice(message,{persist=false,retry=false,reset=false}={}){clearNotice();$('notice').textContent=message;$('notice-wrap').hidden=false;$('retry').hidden=!retry;$('reset-session').hidden=!reset
  if(!persist)noticeTimer=setTimeout(clearNotice,5500)}
function joinPage(code=''){show('join');codeInput.value=code;codeInput.readOnly=!!code;if(code)nameInput.focus();else codeInput.focus()}
function sessionKey(s){return `marble.v2.${s.role}.${s.code}`}
function remember(s){session=s;save(sessionKey(s),s);history.replaceState(null,'',`/?${s.role==='host'?'host':'room'}=${s.code}`);show('restore');connect()}
async function post(path,body){
  const controller=new AbortController(),timeout=setTimeout(()=>controller.abort(),8000)
  try{const r=await fetch(path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),signal:controller.signal});const data=await r.json();if(!r.ok)throw Error(data.error);return data}
  catch(e){if(e.name==='TypeError'||e.name==='AbortError')throw Error('서버에 연결할 수 없어요. 네트워크를 확인하고 다시 시도해 주세요.');throw e}
  finally{clearTimeout(timeout)}
}
$('create').onclick=async e=>{const b=e.currentTarget;b.disabled=true;clearNotice();try{remember(await post('/api/rooms',{}))}catch(err){notice(err.message)}finally{b.disabled=false}}
$('enter-code').onclick=()=>{history.replaceState(null,'','/?join');joinPage()}
$('home-back').onclick=()=>{history.replaceState(null,'','/');clearNotice();show('home')}
codeInput.addEventListener('input',()=>{codeInput.value=codeInput.value.toUpperCase()})
form.onsubmit=async e=>{e.preventDefault();const code=codeInput.value.trim().toUpperCase();if(!codePattern.test(code)){notice('큰 화면의 6자리 방 코드를 확인해 주세요.');return}
  const existing=read(sessionKey({role:'player',code}));if(existing){remember(existing);return}
  const b=form.querySelector('button');b.disabled=true;clearNotice();try{remember(await post(`/api/rooms/${code}/join`,{name:nameInput.value}))}catch(err){notice(err.message)}finally{b.disabled=false}}
$('help-open').onclick=()=>$('help').showModal()
$('qr-enlarge').onclick=()=>{
  $('large-qr').src=$('qr').src
  $('large-code').textContent=room.code
  $('qr-dialog').showModal()
}
function emit(type,data={}){if(connected&&ws?.readyState===WebSocket.OPEN){ws.send(JSON.stringify({type,...data}));return true}notice('연결을 복구하고 있어요. 잠시 후 다시 눌러 주세요.');return false}
function connection(text){$('connection').hidden=!text;$('connection').textContent=text}
function connect(){
  clearTimeout(retryTimer);clearTimeout(authTimer);clearTimeout(stableTimer);connected=false
  connection(attempts?'재연결 중':'연결 중');controls()
  const socket=new WebSocket(`${location.protocol==='https:'?'wss:':'ws:'}//${location.host}/socket`);ws=socket
  authTimer=setTimeout(()=>{if(ws===socket&&!connected)socket.close()},5500)
  socket.onopen=()=>socket.send(JSON.stringify({type:'auth',code:session.code,token:session.token}))
  socket.onmessage=({data})=>{
    if(ws!==socket)return
    const m=JSON.parse(data)
    if(m.type==='ready'){connected=true;clearTimeout(authTimer);clearNotice();connection('연결됨');stableTimer=setTimeout(()=>{attempts=0},8000);return}
    if(m.type==='state'){const old=room;room=m;clockOffset=m.now-Date.now()
      if(old?.round!==m.round||old?.phase!==m.phase){feedback='';lastCount='';lastItem=null;if(m.phase==='lobby'){latest=null;breakers=[]}}
      if(session.role==='host'){
        if(view!=='host')show('host');board.state(m);renderHost()
        if(old?.phase==='running'&&m.phase==='finished')audio?.cue('result')
      }else{if(view!=='phone')show('phone');renderPhone()}
      clock();return
    }
    if(m.type==='frame'&&session.role==='host'){latest=m;const events=board.frame(m);audio?.events(events);const item=m.events.find(e=>e.type==='item')
      if(item){lastItem={until:performance.now()+1700,text:`${player(item.id)?.name??''} · ${EFFECTS[item.kind]}`}}
      if(room.mode==='ring')showBreakers(m)
      const strike=m.events.findLast(e=>e.kind==='duel')
      if(strike){
        const target=player(strike.id)?.name??'', attacker=player(strike.attacker)?.name??''
        const names={dagger:'단검',sword:'장검',hammer:'해머',saw:'네온 톱'}
        const text=strike.type==='equip'?`${target} · ${names[strike.weapon]} 획득`:strike.type==='crumble'?`${target} · 벽 파괴`:`${attacker} → ${target} · ${strike.type==='out'?'탈락':`하트 −${strike.damage}`}`
        lastItem={until:performance.now()+1500,text}
      }
      renderRanks();clock();return}
    if(m.type==='notice'){if(session.role==='player'){feedback=m.message;phoneStatus()}else {notice(m.message);needsPlayers=m.reason==='quorum'}}
  }
  socket.onclose=e=>{
    if(ws!==socket)return
    connected=false;clearTimeout(authTimer);clearTimeout(stableTimer);connection('연결 끊김');controls();if(view==='phone')phoneStatus()
    if([4002,4003,4004].includes(e.code)){
      if(e.code!==4002)forget(sessionKey(session))
      notice(e.code===4002?'같은 자리가 다른 창에 연결됐어요.': '방이나 참가석이 만료됐어요. 다시 입장해 주세요.',{persist:true,retry:e.code===4002,reset:true});return}
    if(attempts>=6){notice('자동 재연결을 마쳤어요. 네트워크를 확인한 뒤 다시 연결해 주세요.',{persist:true,retry:true,reset:true});return}
    const delay=Math.min(4500,350*2**attempts);attempts++
    connection(`재연결 ${attempts}/6`);retryTimer=setTimeout(connect,delay)
  }
}
$('retry').onclick=()=>{attempts=0;clearNotice();connect()}
$('reset-session').onclick=()=>{clearTimeout(retryTimer);clearNotice();forget(sessionKey(session));const {role,code}=session;session=room=latest=ws=null;connection('');history.replaceState(null,'',role==='host'?'/':`/?room=${code}`);if(role==='host')show('home');else joinPage(code)}
function player(id){return room.players.find(s=>s.id===id)}
function controls(){
  const lobby=connected&&room?.phase==='lobby';for(const b of all('[data-mode],#start,#random,[data-key]'))b.disabled=!lobby
  $('next').disabled=!connected||room?.phase!=='finished'
}
for(const b of all('[data-mode]'))b.onclick=()=>emit('select',{mode:b.dataset.mode})
$('random').onclick=()=>emit('select',{mode:'random'})
function getAudio(){if(view!=='host')return;audio??=new ArcadeAudio();audio.set(Number($('volume').value)/100,$('mute').getAttribute('aria-pressed')==='true');audio.unlock();return audio}
$('start').onclick=()=>{getAudio();clearNotice();emit('start')}
$('next').onclick=()=>{getAudio().generation++;clearNotice();emit('next')}
const settings=read('marble.v2.sound')??{};if(Number.isFinite(settings.volume))$('volume').value=settings.volume
function soundUI(muted){const volume=Number($('volume').value);$('mute').setAttribute('aria-pressed',String(muted));$('mute').textContent=muted?'음소거 해제':'음소거';$('volume-label').textContent=`${volume}%`;save('marble.v2.sound',{volume,muted});audio?.set(volume/100,muted)}
soundUI(settings.muted===true)
$('mute').onclick=()=>{getAudio();soundUI($('mute').getAttribute('aria-pressed')!=='true')}
$('volume').oninput=()=>{getAudio();soundUI($('mute').getAttribute('aria-pressed')==='true')}
$('copy').onclick=async()=>{try{await navigator.clipboard.writeText(room.joinUrl);notice('참가 링크를 복사했어요.')}catch{const range=document.createRange();range.selectNodeContents($('join-url'));getSelection().removeAllRanges();getSelection().addRange(range);notice('참가 주소를 선택했어요. 복사해 주세요.')}}
function marbleIcon(slot,cls){const icon=node('canvas',cls);icon.width=icon.height=96;icon.setAttribute('aria-hidden','true');paintMarbleIcon(icon,slot);return icon}
function showBreakers(f){
  const remaining=`남은 링 ${f.rings.length+f.incomingRings}개`
  if($('ring-remaining').textContent!==remaining)$('ring-remaining').textContent=remaining
  const hits=f.events.filter(e=>e.type==='shatter')
  if(!hits.length)return
  for(const e of hits){
    if(e.combo>1&&breakers[0]?.id===e.id)breakers[0].count=e.combo
    else breakers.unshift({id:e.id,count:e.combo??1})
  }
  breakers=breakers.slice(0,2)
  $('ring-breakers').replaceChildren(...breakers.flatMap(({id,count})=>{
    const p=player(id);if(!p)return []
    const chip=node('span','breaker');chip.dataset.player=id;chip.style.setProperty('--c',p.color)
    chip.append(marbleIcon(p.slot,'score-marble'),node('b','',p.name),node('span','',count>1?`${count}연쇄`:'파괴'))
    return [chip]
  }))
}
function renderHost(){
  const {phase,mode}=room;$('host').dataset.phase=phase;$('round-num').textContent=`라운드 ${String(room.round).padStart(2,'0')}`;$('mode-title').textContent=modes[mode][0];$('rule').textContent=modes[mode][1];$('phase').textContent=phases[phase]
  if($('qr').src!==`${location.origin}/api/rooms/${room.code}/qr.png`)$('qr').src=`/api/rooms/${room.code}/qr.png`
  $('code').textContent=room.code;$('join-url').href=room.joinUrl;$('join-url').textContent=room.joinUrl
  if(phase!=='lobby' && $('qr-dialog').open)$('qr-dialog').close()
  $('invite').hidden=phase!=='lobby';$('start').hidden=phase==='finished';$('next').hidden=phase!=='finished';$('board-empty').hidden=room.players.length>0
  for(const b of all('[data-mode]'))b.setAttribute('aria-pressed',String(mode===b.dataset.mode))
  const online=room.players.filter(p=>p.online).length
  if(needsPlayers && online>=2)clearNotice()
  const inLobby=phase==='lobby', rankingPanel=$('rank-panel')
  const column=document.querySelector('.arena-column')
  if (inLobby && column.lastElementChild!==rankingPanel) column.append(rankingPanel)
  if (!inLobby && column.firstElementChild!==rankingPanel) column.prepend(rankingPanel)
  $('guide').hidden=inLobby
  $('scoring').textContent=scoring[mode]
  $('item-guide').hidden=mode!=='territory'
  $('setup').hidden=!(inLobby || phase==='finished')
  $('setup-title').textContent=inLobby?'게임 설정':'다음 경기'
  document.querySelector('.modes').hidden=!inLobby
  $('random').hidden=!inLobby
  $('host-hint').textContent=phase==='lobby'?(online<2?'연결된 참가자가 2명 이상이면 시작할 수 있어요.':`${online}명 준비 완료 · 시작하면 위치가 잠겨요.`):phase==='finished'?'같은 방에서 다음 경기를 준비할 수 있어요.':'출발 위치가 잠겼어요.'
  $('rank-heading').textContent=phase==='lobby'?'참가자':phase==='finished'?'최종 순위':'경기 순위';$('count').textContent=phase==='lobby'?`${online}명 연결 · 최대 12명`:`${room.entrants.length}명 출전`
  const overlay=$('overlay');if(phase==='finished')column.prepend(overlay);else if(overlay.parentElement===column)column.querySelector('.screen').after(overlay)
  $('ring-callout').hidden=mode!=='ring'||!['running','countdown'].includes(phase)
  if(!breakers.length){$('ring-breakers').replaceChildren();$('ring-remaining').textContent=`남은 링 ${(room.layout??latest)?.rings?.length+(room.layout??latest)?.incomingRings||24}개`}
  overlay.hidden=!['countdown','finished'].includes(phase);overlay.dataset.kind=phase
  if(phase==='countdown'){$('overlay-label').textContent='출발 준비';$('overlay-value').textContent=remainingCount()}
  if(phase==='finished'){const wins=room.result.filter(r=>r.rank===1),p=player(wins[0].id);$('overlay-label').textContent=wins.length>1?`공동 우승 · ${wins.length}명`:'이번 라운드 우승'
    overlay.style.setProperty('--winner',wins.length===1?p.color:'#ffe398')
    $('overlay-value').replaceChildren(...(wins.length===1?[marbleIcon(p.slot,'winner-marble'),node('span','winner-name',p.name)]:[node('span','winner-name',wins.length>2?`${p.name} 외 ${wins.length-1}명`:wins.map(w=>player(w.id).name).join(' · '))]))}
  controls();renderRanks()
}
function node(tag,cls,txt){const el=document.createElement(tag);if(cls)el.className=cls;if(txt!=null)el.textContent=txt;return el}
function renderRanks(){
  const scores=room.result??(room.phase==='running'?latest?.ranking:null)
  const rows=scores?scores.map(row=>({...row,p:player(row.id)})):room.players.filter(p=>room.phase==='lobby'||room.entrants.includes(p.id)).map(p=>({p,text:p.online?'준비':'재연결'}))
  const signature=JSON.stringify([room.phase,rows]);if(signature===rankSignature)return;rankSignature=signature
  if(!rows.length){$('ranking').replaceChildren(node('p','rank-empty','QR로 입장하면 이곳에 구슬이 모여요.'));return}
  $('ranking').replaceChildren(...rows.map(({p,rank,text,fraction},i)=>{const el=node('div','row');if(rank){el.dataset.rank=rank;if(i<3)el.classList.add('score-lead')}el.style.setProperty('--c',p.color);el.append(node('span','num',rank?`${rank}위`:`${p.slot+1}`),rank?marbleIcon(p.slot,'score-marble'):node('span','marble'),node('b','',p.name),node('small','',text));if(rank){const bar=node('span','bar'),fill=node('i');fill.style.width=`${Math.max(1,fraction*100)}%`;bar.append(fill);el.append(bar)}return el}))
}
function renderPhone(){
  const me=player(session.id);if(!me)return
  const phase=room.phase;$('phone').dataset.phase=phase;$('phone-room').textContent=`방 ${room.code}`;$('phone-round').textContent=`라운드 ${room.round}`
  $('phone-title').textContent={lobby:'출발 위치 선택',countdown:'이제 큰 화면을 봐주세요',running:'이제 큰 화면을 봐주세요',finished:'라운드 종료'}[phase]
  const showLayout=!!room.layout && ['lobby','countdown'].includes(phase)
  $('phone-board').hidden=!showLayout;$('spawn-map').hidden=showLayout
  if(showLayout)phoneBoard.state(room,me.id)
  $('phone-copy').textContent=phase==='lobby'?(showLayout?'방향 버튼으로 움직이면 실제 출발점이 바뀌어요.':'방향 버튼으로 빈 출발 칸을 골라요.'):'내 구슬의 경기는 큰 화면에서 볼 수 있어요.'
  paintMarbleIcon($('my-color'),me.slot);$('my-name').textContent=me.name;$('position').textContent=`가로 ${me.x+1} · 세로 ${me.y+1}`
  const signature=JSON.stringify(room.players.map(p=>[p.id,p.x,p.y]));if(signature!==phoneMapSignature){phoneMapSignature=signature
    $('spawn-map').replaceChildren(...room.players.map(p=>{const b=node('canvas',`map-ball${p.id===me.id?' mine':''}`);b.width=b.height=96;paintMarbleIcon(b,p.slot);b.style.left=`${(p.x+.5)*100/7}%`;b.style.top=`${(p.y+.5)*20}%`;b.title=`${p.name} · 가로 ${p.x+1}, 세로 ${p.y+1}`;return b}))}
  controls();phoneStatus()
}
function remainingCount(){return Math.max(1,Math.ceil((room.startsAt-Date.now()-clockOffset)/1000))}
function phoneStatus(){if(!room)return;let msg=feedback
  if(!connected)msg='연결을 복구하는 중이에요.'
  else if(room.phase==='countdown')msg=`출발까지 ${remainingCount()} · 출발 위치가 잠겼어요.`
  else if(room.phase==='running')msg='출발 위치가 잠겼어요. 큰 화면을 봐주세요.'
  else if(room.phase==='finished'){const row=room.result.find(r=>r.id===session.id);msg=row?`${row.rank}위 · ${row.text}　다음 라운드를 기다려 주세요.`:'다음 라운드를 기다려 주세요.'}
  else if(!msg)msg='흰 테두리가 내 구슬이에요.'
  if($('player-status').textContent!==msg)$('player-status').textContent=msg
}
function clock(){if(!room)return;if(view==='phone'){if(room.phase==='countdown')phoneStatus();return}if(view!=='host')return
  const phase=room.phase;const time=latest?.time??0,total=room.duration
  const remaining=Math.max(0,Math.ceil(total-time)), finalStretch=phase==='running'&&remaining<=5
  $('clock').classList.toggle('final-stretch',finalStretch)
  $('clock').textContent=phase==='lobby'?`출발 위치 · ${total}초 경기`:phase==='countdown'?'위치 잠금':phase==='finished'?'경기 종료':finalStretch?`막판 · ${remaining}초`:`남은 시간 ${remaining}초`
  if(phase==='countdown'){const n=remainingCount();$('overlay-value').textContent=n;if(n!==lastCount){audio?.cue('count');lastCount=n}}
  $('field-caption').textContent=phase==='lobby'?(room.layout?'이 배치 그대로 출발해요.':'출발 격자 · 가로 7칸 × 세로 5칸'):lastItem?.until>performance.now()?lastItem.text:captions[room.mode]
}
function move(key){if(view==='phone'&&connected&&room.phase==='lobby')emit('move',{key})}
for(const b of all('[data-key]'))b.onclick=()=>move(b.dataset.key)
let lastKey=0;document.addEventListener('keydown',e=>{if(view!=='phone'||!keys.has(e.key)||e.altKey||e.metaKey||e.ctrlKey||$('help').open)return;e.preventDefault();if(!e.repeat||performance.now()-lastKey>100){lastKey=performance.now();move(e.key)}})
setInterval(clock,125)
const params=new URLSearchParams(location.search),role=params.has('host')?'host':'player',code=(params.get(role==='host'?'host':'room')??'').toUpperCase()
if(codePattern.test(code)){const s=read(sessionKey({code,role}));if(s?.token&&s.code===code&&s.role===role){session=s;show('restore');connect()}else if(role==='player')joinPage(code);else{show('home');notice('이 창에 진행자 자리가 없어요. 원래 창을 열거나 새 방을 만들어 주세요.')}}
else if(params.has('join')||params.has('room'))joinPage();else show('home')
