// The high, inharmonic partial supplies glass. The fast low pitch envelope
// supplies the tap against the wooden rail. Each oscillator counts as a voice.
export class ArcadeAudio {
  volume = .55
  muted = false
  voices = 0
  lastHit = -Infinity
  lastCue = -Infinity
  generation = 0

  unlock() {
    try {
      if (!this.ctx) {
        this.ctx = new AudioContext()
        this.master = this.ctx.createGain()
        this.master.gain.value = this.muted ? 0 : this.volume * .52
        const compressor = this.ctx.createDynamicsCompressor()
        compressor.threshold.value = -15
        compressor.ratio.value = 5
        this.master.connect(compressor)
        compressor.connect(this.ctx.destination)
      }
      if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {})
    } catch { /* Keep the visual game available when Web Audio is unavailable. */ }
  }

  set(volume, muted) {
    this.volume = volume
    this.muted = muted
    if (this.ctx) this.master.gain.setTargetAtTime(muted ? 0 : volume * .52, this.ctx.currentTime, .015)
  }

  note(hz, end, length, gain, delay = 0, type = 'sine') {
    if (!this.ctx || this.ctx.state !== 'running' || this.muted || this.volume <= 0 || this.voices >= 12) return
    const oscillator = this.ctx.createOscillator()
    const envelope = this.ctx.createGain()
    const t = this.ctx.currentTime + delay
    this.voices++
    oscillator.type = type
    oscillator.frequency.setValueAtTime(hz, t)
    oscillator.frequency.exponentialRampToValueAtTime(end, t + length)
    envelope.gain.setValueAtTime(.0001, t)
    envelope.gain.exponentialRampToValueAtTime(gain, t + .003)
    envelope.gain.exponentialRampToValueAtTime(.0001, t + length)
    oscillator.connect(envelope)
    envelope.connect(this.master)
    oscillator.onended = () => {
      this.voices--
      oscillator.disconnect()
      envelope.disconnect()
    }
    oscillator.start(t)
    oscillator.stop(t + length + .005)
  }

  hit(impact, x) {
    const now = performance.now()
    if (now - this.lastHit < 74 || this.voices > 8) return
    this.lastHit = now
    const power = .25 + .75 * impact
    const pitch = 820 + 390 * impact + 160 * x / 840 + Math.random() * 95
    this.note(pitch, pitch * .92, .095, .14 * power)
    this.note(pitch * 2.46, pitch * 2.25, .053, .045 * power)
    this.note(245 + power * 90, 92, .064, .30 * power, 0, 'triangle')
  }

  cue(kind) {
    if (kind === 'result') {
      this.note(523, 523, .16, .21)
      this.note(659, 659, .19, .18, .10)
      this.note(784, 784, .38, .18, .21)
      return
    }
    if (kind === 'count') {
      this.note(490, 460, .085, .12)
      return
    }
    const now = performance.now()
    if (now - this.lastCue < 140) return
    this.lastCue = now
    if (kind === 'out') {
      this.note(320, 130, .19, .2, 0, 'triangle')
      return
    }
    if(kind==='result'){for(const [i,p] of [523,659,784,1047].entries())this.note(p,p*1.008,.2,.14,i*.095);return}
    this.note(704, 760, .11, .17)
    this.note(kind === 'finish' ? 1046 : 936, 1120, .19, .15, .064)
  }

  events(events) {
    if (!this.ctx || !events.length) return
    const generation = this.generation
    const cues = events.filter(e => !['hit','winner'].includes(e.type)).slice(-3)
    const strongest = events.filter(e => e.type === 'hit').sort((a, b) => b.impact - a.impact)[0]
    if (strongest) cues.push(strongest)
    for (const e of cues) {
      setTimeout(() => {
        if (generation !== this.generation) return
        if (e.type === 'hit') this.hit(e.impact, e.x)
        else if(e.type==='stack-land'){
          this.note(170,70,.125,.19,0,'triangle');this.note(520,310,.05,.11)
        } else if(e.type==='stack-out'){
          this.note(360,62,.20,.21,0,'triangle');this.note(990,430,.075,.12)
        } else if(e.type==='tag-pass'){
          this.note(e.remaining<=1.2?1500:910,1190,.095,.15,0,'triangle')
          if(e.ignited)this.note(1250,1440,.11,.11,.055)
        } else if(e.type==='tag-burst'){
          this.note(245,48,.27,.28,0,'triangle');this.note(910,160,.13,.12,.016)
        } else if(e.type==='tag-deal'){
          this.note(615,720,.12,.14,0,'triangle')
        } else if(e.type==='gate-hit'){
          this.hit(.8,e.x);this.note(520+(67-e.hp)*7,285,.068,.11,0,'triangle')
        } else if(e.type==='gate-break'){
          this.note(615,220,.16,.2,0,'triangle');this.note(1080,490,.17,.13,.024)
        } else if(e.type==='charge'){
          this.note(460,815,.09,.15,0,'triangle');this.note(1060,1250,.12,.11,.04)
        } else if(e.type==='launch'){
          this.note(350,940,.13,.12,0,'triangle')
        } else if(e.type==='catch'){
          this.note(740,475,.07,.10,0,'triangle')
        } else if(e.type==='equip'){
          this.note(720,1050,.08,.14);this.note(1320,1540,.12,.14,.065)
        } else if(e.type==='ko'){
          this.note(230,59,.19,.24,0,'triangle');this.note(465,135,.095,.11,0,'triangle')
        } else if(e.type==='strike'){
          this.note(810,370,.083,.18,0,'triangle');this.note(1230,920,.09,.085)
        } else if (e.type === 'shatter') {
          const pitch=650+(e.ring?.id??0)*32+Math.min(6,(e.combo??1)-1)*105
          this.note(pitch*2.6,pitch*1.5,.058,.21,0,'triangle')
          this.note(pitch,pitch*.83,.16,.17)
          this.note(pitch*1.42,pitch*1.31,.19,.11,.025)
        } else this.cue(e.type)
      }, e.delay)
    }
  }
}
