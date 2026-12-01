import {arena,EFFECTS,paintMarbleIcon,shortName} from './board.js'
import {ArcadeAudio} from './audio.js'
const $=id=>document.getElementById(id), all=s=>[...document.querySelectorAll(s)]
const modes={stack:['낙하 블록 생존전','떨어지는 블록에 닿으면 탈락! 착지한 블록은 벽이 돼요.'],tag:['시한폭탄 술래잡기','구슬끼리 튕길 때 폭탄이 넘어가요. 0초에 쥐고 있으면 탈락!'],duel:['네온 무기 난투','숫자 게이트를 부수고 내려가세요. 바닥의 무기는 단 하나!'],ring:['회전 링 탈출','바깥에서 새 링이 조여 와요. 틈이 맞는 순간 연달아 부숴 보세요.'],territory:['컬러 점령전','다른 색 벽에 튕겨 한 칸씩 점령해요. 아이템으로 여러 칸을 빼앗고, 가장 넓은 영역을 차지하면 승리!'],race:['장애물 레이스','핀을 튕겨 결승선으로! 먼저 도착하거나, 시간 안에 가장 멀리 가면 승리해요.'],survival:['자동 생존전','빗금이 켜진 위험 지대를 피하세요. 마지막까지 살아남은 구슬이 승리해요.']}
const captions={stack:'빗금은 낙하 예고 · 떨어지는 블록은 위험 · 쌓인 블록은 벽',tag:'폭탄을 넘겨도 남은 시간은 그대로',duel:'벽에 튕겨 숫자 게이트 돌파 → 무기 쟁탈',ring:'민트색 끝점 사이의 틈을 통과하면 링 파괴',territory:'ϟ 가속　＋ 대형화　▦ 주변 점령',race:'체크 무늬 결승선까지 · 진행 방향 →',survival:'노란 빗금은 예고 · 분홍 빗금은 탈락 구역'}
const arsenal={
  dagger:['단검','🗡️','몸통 충돌로 상대를 탈락시켜요.'],
  hammer:['반동 해머','🔨','벽에 튕긴 뒤 0.7초 동안 빛나요. 그때 몸통이 닿으면 상대가 탈락해요.'],
  lance:['네온 창','⇢','구르는 방향으로 창을 겨눠요. 정면은 창끝에 맞으면 탈락, 옆이나 뒤는 그냥 튕겨요.'],
  boomerang:['부메랑','🪃','벽에 튕기면 자동으로 던져요. 날아갈 때나 돌아올 때 맞히면 그 자리에 떨어져요.']
}
const weaponName=w=>(arsenal[w]??arsenal.dagger)[0]
const scoring={stack:'낙하 중인 블록에 닿으면 탈락해요. 착지한 블록에는 튕겨요. 마지막 생존자가 이기고, 시간 안에 여럿이 남으면 공동 우승이에요.',tag:'첫 전달에 타이머가 켜져요. 시간이 끝나면 보유자만 탈락하고, 최후 생존자가 이겨요. 제한 시간에 여럿이 남으면 공동 우승이에요.',duel:'단검을 든 구슬이 상대와 부딪히면 즉시 탈락하고 단검이 떨어져요. 시간이 끝날 때 여럿이 살아 있으면 공동 우승이에요.',ring:'처음 16개에 바깥에서 8개가 더 들어와요. 24초 안에 가장 많이 부순 구슬이 이겨요.',territory:'모두 똑같은 크기와 모양의 직사각형에서 시작해요. 종료 시 점령한 칸 수가 같으면 공동 순위예요.',race:'완주자는 결승선을 통과한 시간순, 미완주자는 최장 진행률순이에요. 기록이 같으면 공동 순위예요.',survival:'마지막 생존자가 승리해요. 제한 시간에 살아 있으면 모두 공동 우승! 탈락자는 생존 시간순이에요.'}
const phases={lobby:'시작 대기',countdown:'출발 준비',running:'경기 중',finished:'경기 종료'}
const form=$('join-form'), codeInput=form.elements.code, nameInput=form.elements.name
const keys=new Set(all('[data-key]').map(b=>b.dataset.key)), board=arena($('board')), phoneBoard=arena($('phone-board'))
let audio,session,ws,room,latest,connected=false,attempts=0,retryTimer,authTimer,stableTimer,noticeTimer
let clockOffset=0,lastCount='',feedback='',view,rankSignature='',phoneMapSignature='',lastItem=null,breakers=[],needsPlayers=false
const cheerButtons=all('[data-cheer]')
let live,cheerTarget,cheerTimer,feedbackTimer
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
      if(old?.round!==m.round||old?.phase!==m.phase){
        feedback='';clearTimeout(feedbackTimer);lastCount='';lastItem=null
        if(old?.round!==m.round||m.phase==='lobby'){live=null;cheerTarget=null;$('cheer-feed').replaceChildren()}
        if(m.phase==='lobby'){latest=null;breakers=[];$('kill-feed').replaceChildren()}
      }
      if(session.role==='host'){
        if(view!=='host')show('host');board.state(m);renderHost()
        if(old?.phase==='running'&&m.phase==='finished')audio?.cue('result')
      }else{if(view!=='phone')show('phone');renderPhone()}
      clock();return
    }
    if(m.type==='live'&&session.role==='player'&&room?.phase==='running'&&room.round===m.round){
      live=m;renderLiveRank();return
    }
    if(m.type==='cheer'&&room&&room.phase!=='lobby'){
      if(session.role==='host'){board.cheer(m);addCheer(m)}
      else if(m.id===session.id){
        const to=m.targetId===session.id?'내 구슬에':`${player(m.targetId).name}에게`
        playerFeedback(`${to} ${m.emoji} 응원을 보냈어요.`)
      }
      return
    }
    if(m.type==='frame'&&session.role==='host'){latest=m;const events=board.frame(m);audio?.events(events);const item=m.events.find(e=>e.type==='item')
      if(item){lastItem={until:performance.now()+1700,text:`${player(item.id)?.name??''} · ${EFFECTS[item.kind]}`}}
      if(room.mode==='ring')showBreakers(m)
      if(room.mode==='stack'){const e=m.events.findLast(e=>e.type==='stack-out');if(e)lastItem={until:performance.now()+1200,text:`${player(e.id)?.name??''} · 낙하 블록에 탈락`}}
      if(room.mode==='tag'){
        const e=m.events.findLast(e=>e.type==='tag-pass'||e.type==='tag-burst')
        if(e)lastItem={until:performance.now()+1300,text:e.type==='tag-burst'?`${player(e.id).name} 탈락`:`${player(e.from).name} → ${player(e.id).name} · ${e.ignited?'점화':'전달'}`}
      }
      if(room.mode==='duel'){
        for(const e of m.events){
          if(e.type==='ko')addKO(e)
          if(e.type==='equip')lastItem={until:performance.now()+1450,text:`${player(e.id)?.name??''} · ${weaponName(e.weapon)} 획득`}
          if(e.type==='gate-break')lastItem={until:performance.now()+1700,text:'게이트 파괴! 전투 아레나가 열렸어요.'}
        }
      }
      renderRanks();clock();return}
    if(m.type==='notice'){if(session.role==='player')playerFeedback(m.message);else {notice(m.message);needsPlayers=m.reason==='quorum'}}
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
const cupEntrant=()=>!room?.cup?.locked||room.cup.roster.includes(session?.id)
function controls(){
  const lobby=connected&&room?.phase==='lobby';for(const b of all('[data-mode],[data-weapon],#start,#random,[data-key]'))b.disabled=!lobby
  $('cup-toggle').disabled=!lobby||!!room?.cup?.locked
  for(const b of all('[data-key]'))b.disabled=!lobby||!cupEntrant()
  $('next').disabled=!connected||room?.phase!=='finished'
  cheerControls()
}
function cheerControls(){
  const active=connected&&session?.role==='player'&&room?.phase!=='lobby'&&cheerTarget&&!cheerTimer
  for(const button of cheerButtons)button.disabled=!active
}
for(const button of cheerButtons)button.onclick=()=>{
  if(button.disabled||!emit('cheer',{emoji:button.dataset.cheer,targetId:cheerTarget}))return
  cheerTimer=setTimeout(()=>{cheerTimer=null;cheerControls()},1200)
  cheerControls()
}
for(const b of all('[data-mode]'))b.onclick=()=>emit('select',{mode:b.dataset.mode})
for(const b of all('[data-weapon]'))b.onclick=()=>emit('duel-weapon',{weapon:b.dataset.weapon})
$('cup-toggle').onclick=()=>{clearNotice();emit('cup',{enabled:!room.cup})}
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
  $('invite').hidden=phase!=='lobby'||!!room.cup?.locked;$('start').hidden=phase==='finished';$('next').hidden=phase!=='finished';$('board-empty').hidden=room.players.length>0
  for(const b of all('[data-mode]'))b.setAttribute('aria-pressed',String(mode===b.dataset.mode))
  const online=room.players.filter(p=>p.online).length
  if(needsPlayers && online>=2)clearNotice()
  const inLobby=phase==='lobby', rankingPanel=$('rank-panel')
  const column=document.querySelector('.arena-column')
  if (inLobby && column.lastElementChild!==rankingPanel) column.append(rankingPanel)
  if (!inLobby && column.firstElementChild!==rankingPanel) column.prepend(rankingPanel)
  renderCup(column)
  $('guide').hidden=inLobby
  $('scoring').textContent=mode==='duel'?`${(arsenal[room.duelWeapon]??arsenal.dagger)[2]} 처치하면 무기가 떨어져요.`:scoring[mode]
  $('duel-weapons').hidden=!inLobby||mode!=='duel'
  for(const b of all('[data-weapon]'))b.setAttribute('aria-pressed',String(room.duelWeapon===b.dataset.weapon))
  $('item-guide').hidden=mode!=='territory'
  $('setup').hidden=!(inLobby || phase==='finished')
  $('setup-title').textContent=inLobby?'게임 설정':'다음 경기'
  document.querySelector('.modes').hidden=!inLobby||!!room.cup
  $('random').hidden=!inLobby||!!room.cup
  $('cup-toggle').hidden=!inLobby||!!room.cup?.locked
  $('cup-toggle').setAttribute('aria-pressed',String(!!room.cup))
  $('cup-toggle').textContent=room.cup?'일반 경기로 돌아가기':'🏆 마블컵 · 3종목'
  const nextMode=room.cup?.modes[room.cup.index+1]
  const nextLabel=room.cup?.complete?'대기실로 돌아가기':nextMode?`다음 종목 준비 · ${modes[nextMode][0]}`:'다음 라운드'
  $('next').textContent=nextLabel
  $('host-hint').textContent=phase==='lobby'?(online<2?'연결된 참가자가 2명 이상이면 시작할 수 있어요.':`${online}명 준비 완료 · 시작하면 위치가 잠겨요.`):phase==='finished'?'같은 방에서 다음 경기를 준비할 수 있어요.':'출발 위치가 잠겼어요.'
  $('rank-heading').textContent=phase==='lobby'?'참가자':phase==='finished'?'최종 순위':'경기 순위';$('count').textContent=phase==='lobby'?`${online}명 연결 · 최대 12명`:`${room.entrants.length}명 출전`
  const overlay=$('overlay');if(phase==='finished'&&!room.cup)column.prepend(overlay);else if(overlay.parentElement===column)column.querySelector('.screen').after(overlay)
  $('kill-feed').hidden=mode!=='duel'||!['running','finished'].includes(phase)
  $('tag-status').hidden=mode!=='tag'||phase!=='running'
  $('ring-callout').hidden=mode!=='ring'||!['running','countdown'].includes(phase)
  if(!breakers.length){$('ring-breakers').replaceChildren();$('ring-remaining').textContent=`남은 링 ${(room.layout??latest)?.rings?.length+(room.layout??latest)?.incomingRings||24}개`}
  overlay.hidden=!['countdown','finished'].includes(phase)||phase==='finished'&&!!room.cup;overlay.dataset.kind=phase
  if(phase==='countdown'){$('overlay-label').textContent='출발 준비';$('overlay-value').textContent=remainingCount()}
  if(phase==='finished'){const wins=room.result.filter(r=>r.rank===1),p=player(wins[0].id);$('overlay-label').textContent=wins.length>1?`공동 우승 · ${wins.length}명`:mode==='duel'?'Winner!':'이번 라운드 우승'
    overlay.style.setProperty('--winner',wins.length===1?p.color:'#ffe398')
    $('overlay-value').replaceChildren(...(wins.length===1?[marbleIcon(p.slot,'winner-marble'),node('span','winner-name',p.name)]:[node('span','winner-name',wins.length>2?`${p.name} 외 ${wins.length-1}명`:wins.map(w=>player(w.id).name).join(' · '))]))}
  controls();renderRanks()
}
function node(tag,cls,txt){const el=document.createElement(tag);if(cls)el.className=cls;if(txt!=null)el.textContent=txt;return el}
function renderCup(column){
  const cup=room.cup,panel=$('cup-panel');panel.hidden=!cup
  if(!cup)return
  if(room.phase==='finished')column.prepend(panel)
  else column.querySelector('.arena').before(panel)
  panel.dataset.phase=room.phase
  panel.dataset.complete=String(cup.complete)
  $('cup-title').textContent=`마블컵 · ${cup.index+1}/${cup.modes.length}`
  $('cup-stages').replaceChildren(...cup.modes.map((mode,i)=>{
    const el=node('li','',`${i+1}. ${modes[mode][0]}`)
    if(i===cup.index)el.setAttribute('aria-current','step')
    if(i<cup.index||i===cup.index&&cup.scored)el.classList.add('settled')
    return el
  }))
  const showResult=room.phase==='finished'&&cup.scored
  const eventWinner=$('cup-event-winner');eventWinner.hidden=!showResult
  if(showResult){const names=room.result.filter(r=>r.rank===1).map(r=>player(r.id).name);eventWinner.textContent=`${modes[room.mode][0]} ${names.length>1?'공동 1위':'1위'} · ${names.join(' · ')}`}
  const champion=$('cup-champion');champion.hidden=!cup.complete
  if(cup.complete){const wins=cup.standings.filter(r=>r.rank===1);champion.replaceChildren(node('h3','',wins.length>1?'마블컵 공동 우승':'마블컵 우승'),...wins.map(row=>{const p=player(row.id),winner=node('div','cup-winner');winner.append(marbleIcon(p.slot,'score-marble'),node('b','',p.name),node('span','',`${row.total}점`));return winner}))}
  const showScores=cup.standings.length>0&&(cup.index>0||showResult)
  $('cup-score-heading').hidden=!showScores
  $('cup-standings').hidden=!showScores
  $('cup-standings').replaceChildren(...(showScores?cup.standings.map(row=>{
    const p=player(row.id),el=node('li','cup-row');el.dataset.rank=row.rank;el.dataset.player=row.id;el.style.setProperty('--c',p.color)
    const name=node('b','cup-name',p.name), detail=node('small','cup-change')
    if(showResult){const change=row.previousRank&&row.previousRank!==row.rank?` · ${row.previousRank}위 → ${row.rank}위`:'';detail.textContent=`종목 ${row.eventRank}위 +${row.points}점${change}`}
    el.append(node('span','cup-place',`${row.rank}위`),marbleIcon(p.slot,'score-marble'),name,node('strong','cup-total',`${row.total}점`))
    if(showResult)el.append(detail)
    return el
  }):[]))
}
function addKO(e){
  const a=player(e.attacker),b=player(e.id);if(!a||!b)return
  const entry=node('div','kill-entry'), feed=$('kill-feed')
  entry.append(marbleIcon(a.slot,'kill-icon'),node('span','kill-name',a.name),node('span','kill-dagger',(arsenal[e.weapon]??arsenal.dagger)[1]),marbleIcon(b.slot,'kill-icon'),node('span','kill-name victim',b.name))
  feed.prepend(entry);while(feed.childElementCount>4)feed.lastElementChild.remove()
  setTimeout(()=>entry.classList.add('fading'),3800);setTimeout(()=>entry.remove(),4800)
}
function addCheer(m){
  const sender=player(m.id),target=player(m.targetId)
  if(!sender||!target)return
  const names=sender.id===target.id?sender.name:`${sender.name} → ${target.name}`
  const entry=node('span','cheer-entry',`${names} ${m.emoji}`),feed=$('cheer-feed')
  feed.prepend(entry)
  while(feed.childElementCount>3)feed.lastElementChild.remove()
  setTimeout(()=>entry.classList.add('fading'),2200);setTimeout(()=>entry.remove(),2500)
}
function renderRanks(){
  const scores=room.result??(room.phase==='running'?latest?.ranking:null)
  const rows=scores?scores.map(row=>({...row,p:player(row.id)})):room.players.filter(p=>room.phase==='lobby'||room.entrants.includes(p.id)).map(p=>({p,text:p.online?'준비':'재연결'}))
  const signature=JSON.stringify([room.phase,rows]);if(signature===rankSignature)return;rankSignature=signature
  if(!rows.length){$('ranking').replaceChildren(node('p','rank-empty','QR로 입장하면 이곳에 구슬이 모여요.'));return}
  $('ranking').replaceChildren(...rows.map(({p,rank,text,fraction},i)=>{const el=node('div','row');if(rank){el.dataset.rank=rank;if(i<3)el.classList.add('score-lead')}el.style.setProperty('--c',p.color);el.append(node('span','num',rank?`${rank}위`:`${p.slot+1}`),rank?marbleIcon(p.slot,'score-marble'):node('span','marble'),node('b','',p.name),node('small','',text));if(rank){const bar=node('span','bar'),fill=node('i');fill.style.width=`${Math.max(1,fraction*100)}%`;bar.append(fill);el.append(bar)}return el}))
}
function renderPhone(){
  const me=player(session.id);if(!me)return
  const phase=room.phase;$('phone').dataset.phase=phase;$('phone-room').textContent=`방 ${room.code}`;$('phone-round').textContent=room.cup?`마블컵 ${room.cup.index+1}/3`:`라운드 ${room.round}`
  $('phone-title').textContent={lobby:'출발 위치 선택',countdown:'구슬 응원석',running:'구슬 응원석',finished:'라운드 종료'}[phase]
  const showLayout=!!room.layout && ['lobby','countdown'].includes(phase)
  $('phone-board').hidden=!showLayout;$('spawn-map').hidden=showLayout
  if(showLayout)phoneBoard.state(room,me.id)
  $('phone-copy').textContent=phase==='lobby'?(showLayout?'방향 버튼으로 움직이면 실제 출발점이 바뀌어요.':'방향 버튼으로 빈 출발 칸을 골라요.'):'응원할 구슬을 고른 뒤 버튼을 누르면 큰 화면에 응원이 떠요.'
  paintMarbleIcon($('my-color'),me.slot);$('my-name').textContent=me.name;$('position').textContent=`가로 ${me.x+1} · 세로 ${me.y+1}`
  const signature=JSON.stringify(room.players.map(p=>[p.id,p.x,p.y]));if(signature!==phoneMapSignature){phoneMapSignature=signature
    $('spawn-map').replaceChildren(...room.players.map(p=>{const b=node('canvas',`map-ball${p.id===me.id?' mine':''}`);b.width=b.height=96;paintMarbleIcon(b,p.slot);b.style.left=`${(p.x+.5)*100/7}%`;b.style.top=`${(p.y+.5)*20}%`;b.title=`${p.name} · 가로 ${p.x+1}, 세로 ${p.y+1}`;return b}))}
  $('cheer-panel').hidden=phase==='lobby'
  if(phase!=='lobby'){
    if(!cheerTarget)renderCheerTargets()
    renderLiveRank()
  }
  controls();phoneStatus()
}
function renderCheerTargets(){
  cheerTarget=session.id
  const group=$('cheer-targets')
  group.replaceChildren(...room.players.map(p=>{
    const button=node('button','cheer-target');button.type='button'
    button.dataset.targetId=p.id;button.style.setProperty('--c',p.color)
    button.setAttribute('aria-label',p.name);button.title=p.name
    button.setAttribute('aria-pressed',String(p.id===cheerTarget))
    const dot=node('i','cheer-dot');dot.setAttribute('aria-hidden','true')
    button.append(dot,node('span','',shortName(p.name)))
    button.onclick=()=>{cheerTarget=p.id;for(const chip of group.children)chip.setAttribute('aria-pressed',String(chip===button))}
    return button
  }))
}
function renderLiveRank(){
  const {phase,mode}=room
  const row=(phase==='finished'?room.result:live?.ranking)?.find(r=>r.id===session.id)
  const record=row?`${modes[mode][0]} · ${row.rank}위 · ${row.text}`:modes[mode][0]
  const summary=$('live-summary'),badge=$('live-badge')
  if(summary.textContent!==record)summary.textContent=record
  let state='ready',label=phases[phase]
  if(!room.entrants.includes(session.id)){state='watching';label='관전 중'}
  else if(mode==='race'&&row?.fraction===1){state='finished';label='완주'}
  else if(phase==='finished')state='finished'
  else if(phase==='running'&&live){
    const alive=live.alive.includes(session.id)
    state=alive?'alive':'out';label=alive?'생존 중':'탈락'
  }
  badge.dataset.state=state
  if(badge.textContent!==label)badge.textContent=label
}
function playerFeedback(message){
  clearTimeout(feedbackTimer);feedback=message;phoneStatus()
  if(room?.phase!=='lobby')feedbackTimer=setTimeout(()=>{feedback='';phoneStatus()},2500)
}
function remainingCount(){return Math.max(1,Math.ceil((room.startsAt-Date.now()-clockOffset)/1000))}
function phoneStatus(){if(!room)return;let msg
  if(!connected)msg='연결을 복구하는 중이에요.'
  else if(feedback)msg=feedback
  else if(room.phase==='countdown')msg=`출발까지 ${remainingCount()} · 출발 위치가 잠겼어요.`
  else if(room.phase==='running')msg='출발 위치가 잠겼어요.'
  else if(!cupEntrant())msg='이번 마블컵은 큰 화면에서 관전해 주세요.'
  else if(room.phase==='finished'&&room.cup){const row=room.cup.standings.find(r=>r.id===session.id);msg=row?`종목 ${row.eventRank}위 · +${row.points}점 · ${room.cup.complete?'최종':'종합'} ${row.rank}위 (${row.total}점)`:'정산 중이에요.'}
  else if(room.phase==='finished'){const row=room.result.find(r=>r.id===session.id);msg=row?`${row.rank}위 · ${row.text}　다음 라운드를 기다려 주세요.`:'다음 라운드를 기다려 주세요.'}
  else msg='흰 테두리가 내 구슬이에요.'
  if($('player-status').textContent!==msg)$('player-status').textContent=msg
}
function clock(){if(!room)return;if(view==='phone'){if(room.phase==='countdown')phoneStatus();return}if(view!=='host')return
  const phase=room.phase;const time=latest?.time??0,total=room.duration
  const remaining=Math.max(0,Math.ceil(total-time)), finalStretch=phase==='running'&&remaining<=5
  $('clock').classList.toggle('final-stretch',finalStretch)
  $('clock').textContent=phase==='lobby'?`출발 위치 · ${total}초 경기`:phase==='countdown'?'위치 잠금':phase==='finished'?'경기 종료':finalStretch?`막판 · ${remaining}초`:`남은 시간 ${remaining}초`
  if(room.mode==='tag'&&phase==='running'){
    const data=latest?.tag,p=data?.holder?player(data.holder):null
    const band=$('tag-status'),holder=$('tag-holder'),fuse=$('tag-fuse')
    const key=`${p?.id??''}|${data?.resetting??false}`
    if(holder.dataset.current!==key){holder.dataset.current=key;holder.replaceChildren(...(p?[marbleIcon(p.slot,'tag-icon'),node('b','',p.name),node('span','', '폭탄 보유')]:[node('span','',data?.resetting?'다음 폭탄 준비':'첫 보유자 선택 중')]))}
    const remain=data?.remaining
    band.classList.toggle('urgent',remain!=null&&remain<=1.2)
    fuse.textContent=remain==null?(p?'미점화':'—'):`${(Math.ceil(remain*10)/10).toFixed(1)}초`
  }
  if(phase==='countdown'){const n=remainingCount();$('overlay-value').textContent=n;if(n!==lastCount){audio?.cue('count');lastCount=n}}
  $('field-caption').textContent=phase==='lobby'?(room.layout?'이 배치 그대로 출발해요.':'출발 격자 · 가로 7칸 × 세로 5칸'):lastItem?.until>performance.now()?lastItem.text:room.mode==='duel'&&latest?.duel?(latest.duel.gate.hp?`게이트 ${latest.duel.gate.hp} / ${latest.duel.gate.max} · 충돌할 때마다 −1`:latest.duel.flight?(latest.duel.flight.returning?'부메랑 돌아오는 중':'부메랑 비행 중'):latest.duel.holder?`${player(latest.duel.holder)?.name??''} · ${weaponName(latest.duel.weapon)} 보유`:`${weaponName(latest.duel.weapon)} 1개 · 닿으면 장착`):captions[room.mode]
}
function move(key){if(view==='phone'&&connected&&room.phase==='lobby'&&cupEntrant())emit('move',{key})}
for(const b of all('[data-key]'))b.onclick=()=>move(b.dataset.key)
let lastKey=0;document.addEventListener('keydown',e=>{if(view!=='phone'||!keys.has(e.key)||e.altKey||e.metaKey||e.ctrlKey||$('help').open)return;e.preventDefault();if(!e.repeat||performance.now()-lastKey>100){lastKey=performance.now();move(e.key)}})
setInterval(clock,125)
const params=new URLSearchParams(location.search),role=params.has('host')?'host':'player',code=(params.get(role==='host'?'host':'room')??'').toUpperCase()
if(codePattern.test(code)){const s=read(sessionKey({code,role}));if(s?.token&&s.code===code&&s.role===role){session=s;show('restore');connect()}else if(role==='player')joinPage(code);else{show('home');notice('이 창에 진행자 자리가 없어요. 원래 창을 열거나 새 방을 만들어 주세요.')}}
else if(params.has('join')||params.has('room'))joinPage();else show('home')
