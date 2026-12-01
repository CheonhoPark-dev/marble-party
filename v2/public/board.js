const W = 840, H = 440
const NEON = ['#caff2b','#ff288e','#25a3ff','#ff8018','#14ffd2','#a55aff','#ffca28','#ff4045','#30d7ff','#dde4ff','#67ed6e','#f251df']
const COLORS = ['#e3fa82','#ff91b3','#89bcff','#ffa25c','#75e5d1','#c3a2ff','#ffdf81','#f97870','#93e1ff','#cdd1db','#acdd9a','#eda5de']
export const EFFECTS = {boost: '가속', big: '대형화', capture: '주변 점령'}
const glyph = {boost:'ϟ', big:'＋', capture:'▦'}
const reduce = matchMedia('(prefers-reduced-motion: reduce)')
const graphemes = new Intl.Segmenter('ko', {granularity:'grapheme'})
export function shortName(name) {
  const letters=Array.from(graphemes.segment(name),part=>part.segment)
  return letters.length>6?letters.slice(0,5).join('')+'…':name
}
function drawCircle(ctx,x,y,r,fill,stroke,width=1) {
  ctx.beginPath(); ctx.arc(x,y,r,0,Math.PI*2); ctx.fillStyle=fill; ctx.fill()
  if (stroke) {ctx.strokeStyle=stroke; ctx.lineWidth=width; ctx.stroke()}
}
function drawMarble(ctx,x,y,r,slot,dx=0,dy=0,powered=false) {
  const color=NEON[slot]
  // A luminous tube around a dark center; the bright rim tracks the real radius.
  const core=ctx.createRadialGradient(x,y,0,x,y,r)
  core.addColorStop(0,'#0b071c'); core.addColorStop(.59,color+'44');core.addColorStop(1,color+'c8')
  ctx.save()
  if(!reduce.matches){ctx.shadowColor=color;ctx.shadowBlur=20}
  drawCircle(ctx,x,y,r,core,color,Math.max(3.4,r*.29))
  ctx.restore()
  ctx.beginPath();ctx.arc(x,y,r-.5,0,Math.PI*2);ctx.strokeStyle='#fffaff';ctx.lineWidth=1.9;ctx.stroke()
  ctx.save()
  if(!reduce.matches){ctx.shadowColor=color;ctx.shadowBlur=7}
  ctx.fillStyle='#fffaff'
  const gaze=r*.29/Math.max(1,Math.hypot(dx,dy))
  for(const side of [-1,1]) {
    ctx.beginPath()
    ctx.ellipse(x+side*r*.26+dx*gaze,y-r*.06+dy*gaze,r*.13,r*.27,0,0,Math.PI*2)
    ctx.fill()
    if(powered) {
      const ex=x+side*r*.26+dx*gaze, ey=y+dy*gaze*.65
      ctx.beginPath();ctx.moveTo(ex+side*r*.19,ey-r*.49);ctx.lineTo(ex-side*r*.15,ey-r*.36)
      ctx.strokeStyle='#fff1b8';ctx.lineWidth=Math.max(1.8,r*.18);ctx.lineCap='round';ctx.stroke()
    }
  }
  ctx.restore()
}
export function paintMarbleIcon(canvas,slot) {
  const ctx=canvas.getContext('2d'), size=canvas.width
  ctx.clearRect(0,0,size,size)
  drawMarble(ctx,size/2,size/2,size*.34,slot)
}
export function arena(canvas) {
  const ctx = canvas.getContext('2d')
  let room, ownId, prev, current, received = 0, interval = 80, effects = [], lastBreak, raf = 0
  const trails=new Map(), positions=new Map(), nicknames=new Map()
  let cheers=[]
  function line(x1,y1,x2,y2,stroke,width=1) {
    ctx.beginPath(); ctx.moveTo(x1,y1); ctx.lineTo(x2,y2); ctx.strokeStyle=stroke; ctx.lineWidth=width; ctx.stroke()
  }
  function sparks(e,age,slot) {
    const pickup=e.type==='item'||e.type==='shatter'||e.type==='strike'||e.type==='crumble'||e.kind==='duel'&&e.type==='out'
    if(!pickup&&(e.type!=='hit'||e.impact<.72))return
    const count=pickup?10:6, spread=pickup?39:22, k=age/380
    const color=NEON[e.slot??slot]??'#a8dcff'
    ctx.save();ctx.lineCap='round';ctx.shadowColor=color;ctx.shadowBlur=7
    ctx.globalAlpha=(1-k)**2*.9
    for(let i=0;i<count;i++) {
      const a=e.seq*.71+i*2*Math.PI/count, dx=Math.cos(a),dy=Math.sin(a)
      const start=11+spread*k*(.72+.14*(i%3)), end=start+(pickup?16:10)*(1-k*.7)
      line(e.x+dx*start,e.y+dy*start,e.x+dx*end,e.y+dy*end,'#fff5db',pickup?2.4:1.8)
    }
    ctx.restore()
  }
  const circle=(...args)=>drawCircle(ctx,...args)
  function afterimages(b,x,y,now,active) {
    if(!active||reduce.matches){trails.delete(b.id);return}
    const points=(trails.get(b.id)??[]).filter(p=>now-p.at<230)
    for(const p of points) {
      if(Math.hypot(x-p.x,y-p.y)<b.r*.35)continue
      const life=1-(now-p.at)/230,color=NEON[b.slot]
      ctx.globalAlpha=life*.43
      circle(p.x,p.y,b.r*(.62+.26*life),color+'35',color,2.4)
    }
    ctx.globalAlpha=1
    if(now-(points.at(-1)?.at??-Infinity)>=28)points.push({x,y,at:now})
    trails.set(b.id,points.slice(-7))
  }
  function label(str,x,y,size,color) {
    ctx.fillStyle=color; ctx.font=`bold ${size}px system-ui,sans-serif`; ctx.textAlign='center'; ctx.textBaseline='middle'; ctx.fillText(str,x,y)
  }
  function drawName(id,x,y,r) {
    const label=nicknames.get(id)
    if(!label)return
    ctx.font='bold 13px system-ui,sans-serif'
    const width=ctx.measureText?.(label)?.width ?? label.length * 8
    const half=Math.min(W/2,width/2+7), tx=Math.max(half,Math.min(W-half,x))
    const above=y+r+12+9>H, ty=Math.max(9,Math.min(H-9,above?y-r-12:y+r+12))
    ctx.fillStyle='#151122ed';ctx.beginPath();ctx.roundRect(tx-half,ty-9,half*2,18,9);ctx.fill()
    ctx.fillStyle='#fffaff';ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText(label,tx,ty)
    return above
  }
  function lobbyPosition(player) {
    if(!player)return
    const {x,y}=player
    if(Number.isInteger(x)&&x>=0&&x<7&&Number.isInteger(y)&&y>=0&&y<5)
      return {x:(x+.5)*W/7,y:(y+.5)*H/5,r:20}
  }
  function drawCheers(now) {
    const duration=reduce.matches?650:1400
    cheers=cheers.filter(c=>now-c.start<duration)
    for(const c of cheers) {
      const b=positions.get(c.targetId)??room.layout?.balls.find(b=>b.id===c.targetId)
        ??lobbyPosition(room.players?.find(p=>p.id===c.targetId))
      if(!b)continue
      const t=reduce.matches?0:Math.max(0,(now-c.start)/duration), r=15+7*t
      const x=Math.max(r,Math.min(W-r,b.x+c.offset)), y=Math.max(r,b.y-b.r-47-38*t)
      ctx.globalAlpha=Math.min(1,(1-t)*2.5)
      circle(x,y,r,'#332850ed')
      label(c.emoji,x,y,Math.round(20+9*t),'#fffaff')
    }
    ctx.globalAlpha=1
    if(cheers.length)request()
  }
  function grid(cols,rows,color) {
    for(let x=1;x<cols;x++) line(x*W/cols,0,x*W/cols,H,color)
    for(let y=1;y<rows;y++) line(0,y*H/rows,W,y*H/rows,color)
  }
  function floor(now) {
    const wash=ctx.createLinearGradient(0,0,W,H)
    wash.addColorStop(0,'#121650');wash.addColorStop(.49,'#100824');wash.addColorStop(1,'#360c4e')
    ctx.fillStyle=wash;ctx.fillRect(0,0,W,H)
    if(lastBreak && room.mode==='ring') {
      const age=now-lastBreak.at
      if(age>=0&&age<1700) {
        const color=NEON[lastBreak.slot]
        const blend=reduce.matches?.13:.08+.16*Math.min(1,age/180)
        ctx.globalAlpha=blend*(1-age/1700)
        ctx.fillStyle=color;ctx.fillRect(0,0,W,H);ctx.globalAlpha=1
      }
    }
    ctx.fillStyle='#ad91ff16'
    for(let y=13;y<H;y+=28)for(let x=14;x<W;x+=28)ctx.fillRect(x,y,1.3,1.3)
  }
  function lobby() {
    grid(7,5,'#7467cd60')
    for(let i=0;i<35;i++) circle(((i%7)+.5)*W/7,(Math.floor(i/7)+.5)*H/5,1.7,'#5a626e')
    for(const p of room.players??[]) {
      const pos=lobbyPosition(p)
      if(!pos)continue
      positions.set(p.id,pos)
      drawMarble(ctx,pos.x,pos.y,pos.r,p.slot)
      drawName(p.id,pos.x,pos.y,pos.r)
    }
  }
  function course(f) {
    grid(14,8,'#50469935')
    for(let i=1;i<8;i++) {
      ctx.setLineDash([7,10]); line(i*96+38,0,i*96+38,H,'#495866'); ctx.setLineDash([])
    }
    for(let row=0;row<32;row++) for(let col=0;col<2;col++) {
      ctx.fillStyle=(row+col)%2?'#353c45':'#dde2d9'; ctx.fillRect(W-27+col*12,row*14,12,14)
    }
    for(const p of f.pegs) {
      circle(p.x,p.y+3,p.r+1,'#121a20'); circle(p.x,p.y,p.r,'#526578','#a7c3d7',2)
      circle(p.x-3,p.y-4,3,'#cedce0')
    }
  }
  function hazardField(f) {
    grid(21,11,'#5546a950'); const m=f.margin
    ctx.fillStyle='#16191f'; ctx.fillRect(0,0,W,m);ctx.fillRect(0,H-m,W,m);ctx.fillRect(0,0,m,H);ctx.fillRect(W-m,0,m,H)
    ctx.strokeStyle='#ac8591';ctx.lineWidth=2;ctx.strokeRect(m,m,W-2*m,H-2*m)
    const h=f.hazard
    if(!h) return
    const hot=f.time>=h.activeAt, x=h.axis==='x'?h.center-h.half:0,y=h.axis==='y'?h.center-h.half:0
    const w=h.axis==='x'?h.half*2:W,height=h.axis==='y'?h.half*2:H
    ctx.save();ctx.beginPath();ctx.rect(x,y,w,height);ctx.clip()
    ctx.fillStyle=hot?'#db608899':'#ffc7772d';ctx.fillRect(x,y,w,height)
    for(let k=-H;k<W;k+=22) line(k,0,k+H,H,hot?'#ffbad2aa':'#fed08878',3)
    ctx.strokeStyle=hot?'#ffa1bf':'#f8c777';ctx.lineWidth=5;ctx.strokeRect(x,y,w,height)
    label(hot?'위험':'예고',x+w/2,y+height/2,18,hot?'#fff':'#ffe4ab');ctx.restore()
  }
  function stackField(f,t){
    grid(14,11,'#5877ac26')
    const {cells,warning,falling}=f.stack
    const fills=['#694fbb','#286f9c','#34887d','#a46b5e','#835c9d']
    function block(b,y,active){
      const {x,size}=b
      ctx.fillStyle=active?'#bf4767':fills[b.shade];ctx.fillRect(x+1,y+1,size-2,size-2)
      ctx.strokeStyle=active?'#ffb1c2':'#b8c8ef';ctx.lineWidth=active?3:1.25;ctx.strokeRect(x+2,y+2,size-4,size-4)
      line(x+5,y+5,x+size-5,y+5,active?'#ffe0b8':'#e4e8ff',2)
    }
    for(const b of cells)block(b,b.y,false)
    if(warning){
      const xs=new Set(warning.cells.map(b=>b.x))
      for(const x of xs){
        ctx.fillStyle='#ffcb5934';ctx.fillRect(x,0,60,H)
        ctx.save();ctx.beginPath();ctx.rect(x,0,60,H);ctx.clip()
        for(let y=-60;y<H;y+=28)line(x,y+60,x+60,y,'#ffcc6644',2)
        ctx.restore()
      }
      for(const {x,y,size} of warning.cells){ctx.strokeStyle='#ffd078';ctx.lineWidth=2;ctx.strokeRect(x+2,y+2,size-4,size-4)}
      label('▼',Math.min(...xs)+(Math.max(...xs)-Math.min(...xs)+60)/2,26,22,'#ffdb89')
    }
    for(const [i,b] of (falling?.cells??[]).entries()){
      const old=prev?.stack?.falling?.id===falling.id?prev.stack.falling.cells[i]:null
      block(b,old?old.y+(b.y-old.y)*t:b.y,true)
    }
  }
  function tagField(f){
    const m=f.margin
    ctx.fillStyle='#161022';ctx.fillRect(0,0,W,H)
    ctx.fillStyle='#222238';ctx.fillRect(m,m,W-2*m,H-2*m)
    ctx.save();ctx.beginPath();ctx.rect(m,m,W-2*m,H-2*m);ctx.clip();grid(24,12,'#ffa06721');ctx.restore()
    ctx.strokeStyle='#ffab68';ctx.lineWidth=2.5;ctx.strokeRect(m+1,m+1,W-2*m-2,H-2*m-2)
  }
  function drawFuse(x,y,b,remaining,nameAbove){
    const hot=remaining!==null&&remaining<=1.2,tint=hot?'#ff698e':remaining===null?'#d1c1ef':'#ffd276'
    const tx=Math.max(29,Math.min(W-29,x)),ty=Math.max(16,y-b.r-19-(nameAbove?20:0))
    circle(x,y,b.r+7,'transparent',tint,3)
    ctx.fillStyle='#1c1526';ctx.fillRect(tx-25,ty-12,50,24)
    ctx.strokeStyle=tint;ctx.lineWidth=1.4;ctx.strokeRect(tx-25,ty-12,50,24)
    label(remaining===null?'미점화':`${(Math.ceil(remaining*10)/10).toFixed(1)}`,tx,ty,remaining===null?12:17,tint)
  }
  function tagEffect(e,age){
    const t=age/(e.type==='tag-burst'?660:380), burst=e.type==='tag-burst'
    ctx.save();ctx.globalAlpha=Math.max(0,1-t)
    circle(e.x,e.y,13+(burst?88:29)*t,'transparent',burst?'#ff7298':'#ffd276',burst?5:2.4)
    if(burst)for(let i=0;i<16;i++){
      const a=2*Math.PI*i/16+e.seq, dx=Math.cos(a),dy=Math.sin(a),r=16+(45+i%4*9)*t
      line(e.x+dx*r,e.y+dy*r,e.x+dx*(r+12),e.y+dy*(r+12),i%2?'#ff9dbe':'#ffe6a2',3)
    }
    ctx.restore()
  }
  function ringField(rings,previous,t,now) {
    const colors=['#9b83ff','#759bff','#df78ff','#58d8ff','#ff86c4','#76abff','#b1a0ff']
    const disk=ctx.createRadialGradient(W/2,H/2,20,W/2,H/2,204)
    disk.addColorStop(0,'#171331');disk.addColorStop(1,'#0b0821')
    ctx.save();ctx.globalAlpha=.28;circle(W/2,H/2,204,disk,'#8071bd40',1);ctx.restore()
    const [first,second]=rings
    const aligned=second&&Math.abs(Math.atan2(Math.sin(first.angle-second.angle),Math.cos(first.angle-second.angle)))<.25
    for(const gate of rings.slice().reverse()) {
      const old=previous?.find(g=>g.id===gate.id),{x,y,half}=gate
      const r=old?old.r+(gate.r-old.r)*t:gate.r
      const delta=old?(gate.angle-old.angle+Math.PI*3)%(Math.PI*2)-Math.PI:0
      const angle=gate.angle-delta*(1-t), color=colors[gate.id%colors.length], inner=gate.id===rings[0].id
      const arc=(stroke,width)=>{ctx.beginPath();ctx.arc(x,y,r,angle+half,angle+Math.PI*2-half);ctx.strokeStyle=stroke;ctx.lineWidth=width;ctx.stroke()}
      ctx.save();ctx.lineCap='round'
      arc(color+'46',inner?8:3);arc(color,inner?3.6:1.7);arc('#eeeaff',inner?1.5:.55)
      const open=aligned&&(inner||gate.id===second.id)
      if(open&&!reduce.matches){ctx.shadowBlur=9;ctx.shadowColor='#80fff4'}
      for(const a of [angle-half,angle+half])circle(x+Math.cos(a)*r,y+Math.sin(a)*r,open?4.6:inner?3.8:2.3,open?'#e5fffb':'#8bffe1')
      ctx.restore()
    }
    if(!reduce.matches) for(const e of effects) {
      const age=now-e.at;if(e.type!=='shatter'||age<0||age>=540)continue
      const k=age/540,{x,y,r,angle,half}=e.ring,color=NEON[e.slot]
      ctx.save();ctx.lineCap='round';ctx.globalAlpha=(1-k)**1.6
      for(let i=0;i<22;i++) {
        const a=angle+half+(Math.PI*2-2*half)*(i+.5)/22,travel=12+(i%4)*7
        const dx=Math.cos(a),dy=Math.sin(a),rad=r+k*travel
        const sx=x+dx*rad,sy=y+dy*rad, twist=a+Math.PI/2+k*((i%3)-1)*1.2,len=(8+i%5*2)*(1-k*.6)
        const ex=Math.cos(twist)*len,ey=Math.sin(twist)*len
        line(sx-ex,sy-ey,sx+ex,sy+ey,color,5*(1-k)+1)
        line(sx-ex,sy-ey,sx+ex,sy+ey,'#fff5f8',1.4)
      }
      ctx.restore()
    }
  }
  function dagger(x,y,angle,color){
    ctx.save();ctx.translate(x,y);ctx.rotate(angle);ctx.lineCap='round';ctx.lineJoin='round'
    if(!reduce.matches){ctx.shadowColor=color;ctx.shadowBlur=9}
    line(-11,0,1,0,'#9d78f6',5);line(1,-5,1,5,color,3)
    ctx.fillStyle='#ecfbff';ctx.beginPath();ctx.moveTo(3,-4);ctx.lineTo(15,-3);ctx.lineTo(21,0);ctx.lineTo(15,3);ctx.lineTo(3,4);ctx.closePath();ctx.fill();ctx.restore()
  }
  function hammer(x,y,angle,charged){
    ctx.save();ctx.translate(x,y);ctx.rotate(angle);ctx.lineCap='round'
    const hue=charged?'#ffdb55':'#a89bd3'
    if(charged&&!reduce.matches){ctx.shadowColor=hue;ctx.shadowBlur=15}
    line(-12,0,9,0,charged?'#ffeaa1':'#8d79ac',5)
    ctx.fillStyle=hue;ctx.fillRect(7,-9,15,18)
    ctx.strokeStyle=charged?'#fffad3':'#e6dbff';ctx.lineWidth=2;ctx.strokeRect(7,-9,15,18)
    line(11,-6,11,6,charged?'#fffdea':'#5d4e80',2);ctx.restore()
  }
  function lance(x,y,angle,length=46){
    ctx.save();ctx.translate(x,y);ctx.rotate(angle)
    if(!reduce.matches){ctx.shadowColor='#5bedff';ctx.shadowBlur=9}
    line(0,0,length-11,0,'#6fddff',3)
    ctx.fillStyle='#e2fbff';ctx.beginPath();ctx.moveTo(length,0);ctx.lineTo(length-13,-5);ctx.lineTo(length-10,0);ctx.lineTo(length-13,5);ctx.closePath();ctx.fill();ctx.restore()
  }
  function boomerang(x,y,angle){
    ctx.save();ctx.translate(x,y);ctx.rotate(angle);ctx.lineCap='round';ctx.lineJoin='round'
    if(!reduce.matches){ctx.shadowColor='#ffa059';ctx.shadowBlur=10}
    line(-11,6,0,-7,'#ffad66',5);line(0,-7,12,5,'#ffd793',5)
    line(-8,4,0,-5,'#fff5d5',1.6);ctx.restore()
  }
  function duelField(d,now){
    const {room:start,arena,gate,knife,walls,floor,bounds}=d
    for(const r of floor){ctx.fillStyle=r===start||r.x===start.x&&r.y===start.y?'#584315':r.y===arena.y?'#151635':'#253054';ctx.fillRect(r.x,r.y,r.w,r.h)}
    ctx.save();ctx.beginPath();for(const r of floor)ctx.rect(r.x,r.y,r.w,r.h);ctx.clip();grid(28,15,'#c7bbff17');ctx.restore()
    for(const [x,y,x2,y2] of walls){const gold=x<=start.x+start.w&&y<start.y+start.h&&y2<=start.y+start.h;line(x,y,x2,y2,gold?'#fcd25b48':'#8b6eff45',7);line(x,y,x2,y2,gold?'#f8d36c':'#a891fa',2)}
    label('출발 구역',145,151,15,'#ffe39d')
    if(!bounds)label(gate.hp?'전투 아레나 · 게이트 잠김':'전투 아레나',120,400,15,'#b3a6fe')
    if(bounds){const {x,y,w,h}=bounds;ctx.fillStyle='#0a0919da';ctx.fillRect(arena.x,arena.y,arena.w,y-arena.y);ctx.fillRect(arena.x,y+h,arena.w,arena.y+arena.h-y-h);ctx.fillRect(arena.x,y,x-arena.x,h);ctx.fillRect(x+w,y,arena.x+arena.w-x-w,h);ctx.strokeStyle='#ff67b5';ctx.lineWidth=2;ctx.strokeRect(x,y,w,h)}
    if(gate.hp){
      const {x,y,w,h,hp,max}=gate, p=1-hp/max, flash=effects.some(e=>e.type==='gate-hit'&&now-e.at>=0&&now-e.at<85)
      ctx.fillStyle=flash?'#fff0ac':`hsl(${48*(1-p)} 84% ${57-p*12}%)`;ctx.fillRect(x,y,w,h)
      ctx.strokeStyle='#fff5db';ctx.lineWidth=2;ctx.strokeRect(x+1,y+1,w-2,h-2);label(String(hp),x+w/2,y+h/2+1,28,'#190f26')
    }
    if(knife){
      const tint={hammer:'#ffe499',lance:'#6eebff',boomerang:'#ffc087'}[d.weapon]??'#7efce7'
      circle(knife.x,knife.y,23,tint+'2c',tint,2)
      if(d.weapon==='hammer')hammer(knife.x-6,knife.y,-.6,false)
      else if(d.weapon==='lance')lance(knife.x-14,knife.y+6,-.5,31)
      else if(d.weapon==='boomerang')boomerang(knife.x,knife.y,-.35)
      else dagger(knife.x-4,knife.y+1,-.48,'#73fff0')
    }
    if(d.flight){
      const p=d.flight, old=prev?.duel?.flight??p
      const k=Math.min(1,Math.max(0,(now-received)/interval)), x=old.x+(p.x-old.x)*k,y=old.y+(p.y-old.y)*k
      const tint=p.returning?'#fff1b2':'#ffab65'
      if(!reduce.matches){line(old.x,old.y,x,y,tint+'78',6)}
      circle(x,y,14,'transparent',tint+'98',1.5)
      boomerang(x,y,reduce.matches?0:now*.018)
    }
  }
  const duelEffectLife=e=>['tag-burst','stack-out'].includes(e.type)?660:e.type==='winner'?1800:e.type==='gate-break'?700:e.type==='shatter'?540:380
  function duelParticles(e,age){
    const duration=duelEffectLife(e),t=age/duration,count=e.type==='winner'?36:e.type==='gate-break'?24:10
    const palette=e.type==='winner'?[NEON[e.slot],'#ffe271','#80ffda','#ff83ca','#fef7ff']:(e.type.startsWith('gate')||e.type==='charge')?['#ffe07a','#ff6d7d','#fff6e0']:[NEON[e.slot]??'#7efce7','#fff5ec','#ae92ff']
    ctx.save();ctx.globalAlpha=Math.min(1,(1-t)*2.3)
    for(let i=0;i<count;i++){const a=i*2.399+e.seq*.37,d=(22+((i*17)%48))*(e.type==='winner'?2.5:1)*t,x=e.x+Math.cos(a)*d,y=e.y+Math.sin(a)*d+28*t*t,size=2+(i%4)*(1-t)
      ctx.fillStyle=palette[i%palette.length];ctx.beginPath();ctx.moveTo(x+Math.cos(a)*size*1.5,y+Math.sin(a)*size*1.5);ctx.lineTo(x+Math.cos(a+2)*size,y+Math.sin(a+2)*size);ctx.lineTo(x+Math.cos(a-2)*size,y+Math.sin(a-2)*size);ctx.closePath();ctx.fill()}
    ctx.restore()
  }
  function territory(f) {
    const {cols,rows}=f.tileGrid
    for(let i=0;i<f.tiles.length;i++) {
      const slot=f.tiles[i];if(slot<0)continue
      ctx.fillStyle=NEON[slot]+'36';ctx.fillRect(i%cols*W/cols,Math.floor(i/cols)*H/rows,W/cols+.5,H/rows+.5)
    }
    const w=W/cols,h=H/rows
    grid(cols,rows,'#a17aff39')
    function seam(x,y,x2,y2,a,b) {
      const color=ctx.createLinearGradient(x,y,x2,y2)
      color.addColorStop(0,a);color.addColorStop(1,b)
      line(x,y,x2,y2,a+'30',11)
      line(x,y,x2,y2,color,3)
      line(x,y,x2,y2,'#fff1ffbf',.9)
    }
    for(let i=0;i<f.tiles.length;i++) {
      const x=i%cols,y=Math.floor(i/cols),slot=f.tiles[i],a=NEON[slot]
      if(!a)continue
      const right=f.tiles[i+1],bottom=f.tiles[i+cols]
      if(x+1<cols && right!==slot)seam((x+1)*w,y*h,(x+1)*w,(y+1)*h,a,NEON[right]??a)
      if(y+1<rows && bottom!==slot)seam(x*w,(y+1)*h,(x+1)*w,(y+1)*h,a,NEON[bottom]??a)
    }
    for(const item of f.items) {
      circle(item.x,item.y,16,'#fff0bc','#25241c',3);label(glyph[item.kind],item.x,item.y,22,'#23221d')
    }
  }
  function draw(now) {
    raf=0
    if(!room||canvas.offsetWidth===0)return
    const scale=Math.min(2,window.devicePixelRatio||1)*canvas.clientWidth/W
    const width=Math.max(1,Math.round(W*scale)),height=Math.max(1,Math.round(H*scale))
    if(canvas.width!==width||canvas.height!==height){canvas.width=width;canvas.height=height}
    ctx.setTransform(width/W,0,0,height/H,0,0)
    floor(now)
    const opening=room.phase==='lobby'||room.phase==='countdown'
    const f=opening?room.layout:current
    if(!f){lobby();drawCheers(now);return}
    const t=Math.min(1,Math.max(0,(now-received)/interval))
    if(room.mode==='race') course(f)
    else if(room.mode==='stack')stackField(f,t)
    else if(room.mode==='tag')tagField(f)
    else if(room.mode==='survival') hazardField(f)
    else if(room.mode==='duel') duelField(f.duel,now)
    else if(room.mode==='ring') ringField(f.rings,opening?null:prev?.rings,t,now)
    else territory(f)
    let activeFuse
    for(const [i,b] of f.balls.entries()) {
      if(!b.alive){positions.set(b.id,b);trails.delete(b.id);if(f.duel)circle(b.x,b.y,12,NEON[b.slot]+'22',NEON[b.slot],2);label('×',b.x,b.y,19,f.duel?NEON[b.slot]:COLORS[b.slot]+'bb');continue}
      const last=(!opening && prev?.balls[i])||b, x=last.x+(b.x-last.x)*t, y=last.y+(b.y-last.y)*t
      positions.set(b.id,{x,y,r:b.r})
      const powered=room.phase==='running'&&!!b.effect&&b.finish==null
      afterimages(b,x,y,now,powered)
      if(!reduce.matches && b.finish==null && t>0) {
        const dx=x-last.x,dy=y-last.y,color=NEON[b.slot], reach=b.boost?1.8:.9
        if(Math.hypot(dx,dy)>1) {
          const streak=ctx.createLinearGradient(x-dx*reach,y-dy*reach,x,y)
          streak.addColorStop(0,color+'00');streak.addColorStop(1,color+'b5')
          ctx.save();ctx.lineCap='round';line(x-dx*reach,y-dy*reach,x,y,streak,b.r*.75);ctx.restore()
        }
      }
      if(lastBreak && lastBreak.id===b.id && now>=lastBreak.at && now-lastBreak.at<850)circle(x,y,b.r+5,'transparent',NEON[b.slot],2.5)
      if(b.id===ownId)circle(x,y,b.r+6,'transparent','#fffaff',2.5)
      if(f.duel&&b.weapon){
        const angle=last.blade+((b.blade-last.blade+3*Math.PI)%(2*Math.PI)-Math.PI)*t
        if(b.weapon==='hammer'){
          if(b.charged)circle(x,y,b.r+6,'#ffe25233','#ffe564',3)
          hammer(x+Math.cos(angle)*19,y+Math.sin(angle)*19,angle,b.charged)
        }else if(b.weapon==='lance')lance(x,y,b.blade)
        else if(b.weapon==='boomerang'){if(!f.duel.flight)boomerang(x+Math.cos(angle)*22,y+Math.sin(angle)*22,angle)}
        else dagger(x+Math.cos(angle)*21,y+Math.sin(angle)*21,angle,NEON[b.slot])
      }
      drawMarble(ctx,x,y,b.r,b.slot,b.x-last.x,b.y-last.y,powered||room.mode==='duel'&&!!b.weapon)
      const nameAbove=drawName(b.id,x,y,b.r)
      if(f.tag&&f.tag.holder===b.id&&room.phase==='running')activeFuse=[x,y,b,f.tag.remaining,nameAbove]
      if(b.effect) {
        const title=EFFECTS[b.effect], tw=title.length*14+10, tx=Math.max(tw/2,Math.min(W-tw/2,x)),ty=Math.max(12,y-b.r-13-(nameAbove?20:0))
        ctx.fillStyle='#1b2026ed';ctx.fillRect(tx-tw/2,ty-10,tw,21);label(title,tx,ty,13,'#fff1ba')
      }
    }
    if(activeFuse)drawFuse(...activeFuse)
    effects=effects.filter(e=>now-e.at<duelEffectLife(e))
    if(!reduce.matches) for(const e of effects){
      const age=now-e.at;if(age<0)continue
      if(e.kind==='tag'){tagEffect(e,age);continue}
      if(e.kind==='stack'){tagEffect({...e,type:e.type==='stack-out'?'tag-burst':'stack-land'},age);continue}
      if(e.kind==='duel'){duelParticles(e,age);continue}
      if(age>=380)continue
      const k=age/380;ctx.globalAlpha=.75*(1-k)
      circle(e.x,e.y,12+(e.type==='item'?28:16)*k,'transparent',e.type==='out'?'#ff99bf':'#fff6d2',2)
      ctx.globalAlpha=1
      sparks(e,age,f.balls.find(b=>b.id===e.id)?.slot)
    }
    drawCheers(now)
    if((room.phase==='running' || room.phase==='finished'&&['ring','duel','tag','stack'].includes(room.mode)) && (t<1 || effects.length || lastBreak&&now-lastBreak.at<1700)) request()
  }
  function request(){if(!raf)raf=requestAnimationFrame(draw)}
  new ResizeObserver(request).observe(canvas)
  return {state(s,id){
      ownId=id
      if(s.round!==room?.round||s.phase==='lobby'){current=prev=null;effects=[];lastBreak=null;cheers=[];positions.clear()}
      if(s.phase!=='running')trails.clear()
      nicknames.clear()
      for(const p of s.players??[])if(p.name)nicknames.set(p.id,shortName(p.name))
      room=s;request()
    },
    cheer({targetId,emoji}) {
      if(!room||room.phase==='lobby')return
      const count=cheers.filter(c=>c.targetId===targetId).length
      cheers.push({targetId,emoji,start:performance.now(),offset:[0,-26,26][count%3]})
      if(cheers.length>12)cheers.shift()
      request()
    },
    frame(f) {
      const now = performance.now()
      interval = Math.max(35, Math.min(140, now - received))
      prev = current
      current = f
      received = now
      const timed = f.events.map(event => {
        const progress = prev && f.time > prev.time ? (event.time - prev.time) / (f.time - prev.time) : 0
        return {...event, delay: interval * Math.max(0, Math.min(1, progress))}
      })
      for (const e of timed) {const effect={...e,at:now+e.delay};effects.push(effect);if(e.type==='shatter')lastBreak=effect}
      effects = effects.slice(-32)
      request()
      return timed
    }
  }
}
