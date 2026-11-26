const W = 840, H = 440
const NEON = ['#caff2b','#ff288e','#25a3ff','#ff8018','#14ffd2','#a55aff','#ffca28','#ff4045','#30d7ff','#dde4ff','#67ed6e','#f251df']
const COLORS = ['#e3fa82','#ff91b3','#89bcff','#ffa25c','#75e5d1','#c3a2ff','#ffdf81','#f97870','#93e1ff','#cdd1db','#acdd9a','#eda5de']
export const EFFECTS = {boost: '가속', big: '대형화', capture: '주변 점령'}
const glyph = {boost:'ϟ', big:'＋', capture:'▦'}
const reduce = matchMedia('(prefers-reduced-motion: reduce)')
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
  const trails=new Map()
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
    for(const p of room.players) drawMarble(ctx,(p.x+.5)*W/7,(p.y+.5)*H/5,20,p.slot)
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
  const toys={dagger:[33,'#8beeff','단검'],sword:[49,'#7affcd','장검'],hammer:[53,'#ffe58a','해머'],saw:[64,'#ff9dce','톱']}
  function toyShape(type,angle,x,y,color,held=true){
    const [reach,tint]=toys[type], end=held?reach:32+reach*.28
    ctx.save();ctx.translate(x,y);ctx.rotate(angle);ctx.lineCap='round';ctx.lineJoin='round'
    const start=held?13:0
    line(start,0,start+12,0,'#a37aae',5)
    if(!reduce.matches){ctx.shadowColor=color;ctx.shadowBlur=7}
    if(type==='hammer'){
      line(start+8,0,end-5,0,color,5);ctx.fillStyle=tint;ctx.fillRect(end-12,-11,14,22)
      line(end-10,-8,end-10,8,'#fff9e4',2)
    }else if(type==='saw'){
      line(start+10,0,end-4,0,tint,13)
      for(let i=start+17;i<end;i+=6){line(i,-8,i+2,-5,'#fff2f8',2);line(i,8,i+2,5,'#fff2f8',2)}
      line(start+11,0,end-3,0,color,4)
    }else{
      line(start+7,-5,start+7,5,color,3)
      ctx.beginPath();ctx.moveTo(start+9,-4);ctx.lineTo(end-5,-3);ctx.lineTo(end,0);ctx.lineTo(end-5,3);ctx.lineTo(start+9,4);ctx.closePath();ctx.fillStyle=tint;ctx.fill()
      line(start+10,0,end-4,0,'#fffaff',1.7)
    }
    ctx.restore()
  }
  function duelField(f,now){
    grid(14,8,'#6a58b838')
    const m=f.margin
    ctx.fillStyle='#090715aa';ctx.fillRect(0,0,W,m);ctx.fillRect(0,H-m,W,m)
    ctx.fillRect(0,m,m,H-2*m);ctx.fillRect(W-m,m,m,H-2*m)
    ctx.strokeStyle='#b56cff';ctx.lineWidth=2;ctx.strokeRect(m+2,m+2,W-2*m-4,H-2*m-4)
    for(const p of f.blocks){
      ctx.fillStyle=p.hp===3?'#362351':'#492443';ctx.fillRect(p.x,p.y,p.w,p.h)
      ctx.strokeStyle=p.hp===3?'#bc84f4':'#f18fcb';ctx.lineWidth=2;ctx.strokeRect(p.x,p.y,p.w,p.h)
      for(let i=0;i<p.hp;i++)ctx.fillRect(p.x+5+i*5,p.y+5,3,3)
      if(p.hp<3){const x=p.x+p.w*.52,y=p.y+p.h*.55;line(x-7,y-7,x+1,y,'#ffe5fc',1);line(x+1,y,x+5,y+7,'#ffe5fc',1)}
    }
    for(const drop of f.weapons){
      const [,tint,name]=toys[drop.type]
      circle(drop.x,drop.y,24,tint+'1f',tint+'a8',1.4)
      toyShape(drop.type,-.45,drop.x-18,drop.y+4,tint,false)
      label(name,drop.x,drop.y+32,14,tint)
    }
    if(!reduce.matches)for(const e of effects){
      const age=now-e.at;if(e.type!=='crumble'||age<0||age>360)continue
      const t=age/360;ctx.globalAlpha=1-t;ctx.fillStyle='#ffb9f2'
      for(let i=0;i<12;i++){const a=i*Math.PI/6;ctx.fillRect(e.x+Math.cos(a)*(10+29*t),e.y+Math.sin(a)*(9+25*t),5,4)}
      ctx.globalAlpha=1
    }
  }
  function duelBlade(b,last,t,x,y){
    const angle=last.blade+((b.blade-last.blade+3*Math.PI)%(2*Math.PI)-Math.PI)*t
    toyShape(b.weapon,angle,x,y,NEON[b.slot])
  }
  function duelHearts(b,x,y){
    for(let i=0;i<5;i++){ctx.fillStyle=i<b.hp?NEON[b.slot]:'#302447';ctx.fillRect(x-15+i*6,y+b.r+8,4,4)}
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
    if(!f){lobby();return}
    const t=Math.min(1,Math.max(0,(now-received)/interval))
    if(room.mode==='race') course(f)
    else if(room.mode==='survival') hazardField(f)
    else if(room.mode==='duel') duelField(f,now)
    else if(room.mode==='ring') ringField(f.rings,opening?null:prev?.rings,t,now)
    else territory(f)
    for(const [i,b] of f.balls.entries()) {
      if(!b.alive){trails.delete(b.id);label('×',b.x,b.y,19,COLORS[b.slot]+'bb');continue}
      const last=(!opening && prev?.balls[i])||b, x=last.x+(b.x-last.x)*t, y=last.y+(b.y-last.y)*t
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
      if(room.mode==='duel'&&b.weapon)duelBlade(b,last,t,x,y)
      drawMarble(ctx,x,y,b.r,b.slot,b.x-last.x,b.y-last.y,powered||room.mode==='duel'&&!!b.weapon)
      if(room.mode==='duel'){duelHearts(b,x,y);if(b.guard)circle(x,y,b.r+3,'transparent','#fff2cf',1.4)}
      if(b.effect) {
        const title=EFFECTS[b.effect], tw=title.length*14+10, tx=Math.max(tw/2,Math.min(W-tw/2,x)),ty=Math.max(12,y-b.r-13)
        ctx.fillStyle='#1b2026ed';ctx.fillRect(tx-tw/2,ty-10,tw,21);label(title,tx,ty,13,'#fff1ba')
      }
    }
    effects=effects.filter(e=>now-e.at<(e.type==='shatter'?540:380))
    if(!reduce.matches) for(const e of effects){
      const age=now-e.at;if(age<0||age>=380)continue
      const k=age/380;ctx.globalAlpha=.75*(1-k)
      circle(e.x,e.y,12+(e.type==='item'?28:16)*k,'transparent',e.type==='out'?'#ff99bf':'#fff6d2',2)
      ctx.globalAlpha=1
      sparks(e,age,f.balls.find(b=>b.id===e.id)?.slot)
    }
    if((room.phase==='running' || room.phase==='finished'&&room.mode==='ring') && (t<1 || effects.length || lastBreak&&now-lastBreak.at<1700)) request()
  }
  function request(){if(!raf)raf=requestAnimationFrame(draw)}
  new ResizeObserver(request).observe(canvas)
  return {state(s,id){ownId=id;if(s.round!==room?.round||s.phase==='lobby'){current=prev=null;effects=[];lastBreak=null}if(s.phase!=='running')trails.clear();room=s;request()},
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
      effects = effects.slice(-16)
      request()
      return timed
    }
  }
}
