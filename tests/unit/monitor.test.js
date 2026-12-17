import test from 'node:test';
import assert from 'node:assert/strict';
import { createMonitorLimiter,MONITOR_CEILING,MONITOR_MAX_GAIN,monitorLookaheadSamples } from '../../src/audio/dsp/monitorLimiter.js';
import { measureSamples } from '../../src/audio/dsp/levels.js';

function process(l,r,rate=48000){
  const limiter=createMonitorLimiter(rate),outL=new Float32Array(l.length),outR=new Float32Array(r.length);
  for(let i=0;i<l.length;i+=128)limiter.process(l.subarray(i,i+128),r.subarray(i,i+128),outL.subarray(i,i+128),outR.subarray(i,i+128));
  return {outL,outR};
}
test('MON-001: normal monitor is unity at 50%, preserves stereo waveform and delay',()=>{
  const rate=48000,n=monitorLookaheadSamples(rate),l=Float32Array.from({length:4800},(_,i)=>.4*Math.sin(i*.05)),r=l.map(x=>x*.3);
  assert.equal(MONITOR_MAX_GAIN*.5,1);
  const {outL,outR}=process(l,r,rate);
  assert.ok(outL.subarray(0,n).every(x=>x===0));
  assert.deepEqual(outL.subarray(n),l.subarray(0,l.length-n));assert.deepEqual(outR.subarray(n),r.subarray(0,r.length-n));
});
test('MON-002: overdrive is peak-limited, retains linked stereo ratio and sine shape',()=>{
  const rate=48000,l=Float32Array.from({length:rate},(_,i)=>2.5*Math.sin(2*Math.PI*1000*i/rate)),r=l.map(x=>x*.25);
  const {outL,outR}=process(l,r,rate),n=monitorLookaheadSamples(rate);
  assert.ok(measureSamples(outL).peak<=MONITOR_CEILING+1e-6);
  assert.ok(measureSamples(outL).peak>MONITOR_CEILING*.98);
  assert.ok(outL.every((x,i)=>Math.abs(outR[i]-.25*x)<1e-6));
  // Steady sine is gain-controlled, not flattened into a square wave.
  const range=outL.subarray(rate/2),m=measureSamples(range);
  assert.ok(Math.abs(m.rms/m.peak-1/Math.sqrt(2))<.015);
  assert.ok(outL.subarray(0,n).every(x=>x===0));
});
