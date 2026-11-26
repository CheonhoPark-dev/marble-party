import test from 'node:test'
import assert from 'node:assert/strict'
import {ArcadeAudio} from '../public/audio.js'

function recording(){
  const a=new ArcadeAudio(),notes=[]
  function param(){return {setValueAtTime(value){this.initial=value},exponentialRampToValueAtTime(value){this.end=value}}}
  a.ctx={state:'running',currentTime:0,
    createGain:()=>({gain:param(),connect(){},disconnect(){}}),
    createOscillator(){const o={frequency:param(),connect(){},disconnect(){},start(t){this.startTime=t},stop(t){this.stopTime=t}};notes.push(o);return o}}
  return {a,notes}
}
test('impact produces a short glass partial and wooden tap; stronger hits raise pitch, repeated hits are limited',()=>{
  const {a,notes}=recording();a.hit(.05,100);assert.equal(notes.length,3);const soft=notes[0].frequency.initial
  assert.equal(notes[2].type,'triangle');assert.ok(notes[1].frequency.initial>2*soft);assert.ok(notes.every(n=>n.stopTime<.11))
  a.hit(1,100);assert.equal(notes.length,3);a.lastHit=-Infinity;a.hit(1,100);assert.equal(notes.length,6);assert.ok(notes[3].frequency.initial>soft)
})
test('items and results use distinct intervals; voice cap, release, mute and zero volume',()=>{
  const {a,notes}=recording();a.cue('item');assert.equal(notes.length,2);assert.ok(notes[1].startTime>0)
  a.cue('result');assert.equal(notes.length,5);assert.ok(notes[4].stopTime>notes[1].stopTime)
  for(let i=0;i<30;i++)a.cue('result');assert.equal(notes.length,12);assert.equal(a.voices,12)
  notes.forEach(n=>n.onended());assert.equal(a.voices,0)
  a.muted=true;a.cue('result');a.muted=false;a.volume=0;a.hit(1,300);assert.equal(notes.length,12)
})
