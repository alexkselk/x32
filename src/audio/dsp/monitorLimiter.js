// Browser monitor only. No channel/bus parameters or meters are affected.
export const MONITOR_MAX_GAIN=2; // 50% = unity; 100% = +6.02 dB
export const MONITOR_CEILING=10**(-1/20); // -1 dBFS sample peak, not a true-peak or SPL guarantee
export const monitorLookaheadSamples=rate=>Math.max(1,Math.round(rate*.005));

/** Stereo-linked 5 ms look-ahead peak limiter. Unity below ceiling. */
export function createMonitorLimiter(rate){
  const n=monitorLookaheadSamples(rate),capacity=n+2;
  const left=new Float32Array(n),right=new Float32Array(n);
  // Monotonic peak queue keeps the maximum over the delayed sample and its lookahead.
  const peaks=new Float64Array(capacity),indices=new Float64Array(capacity);
  let head=0,tail=0,pos=0,index=0,gain=1,minGain=1;
  const attack=1-Math.exp(-1/(.0005*rate)),release=1-Math.exp(-1/(.10*rate));
  const next=i=>(i+1)%capacity,prev=i=>(i+capacity-1)%capacity;
  const clean=x=>Number.isFinite(x)?Math.max(-1e6,Math.min(1e6,x)):0;
  function process(inL,inR,outL,outR){
    minGain=1;
    for(let i=0;i<outL.length;i++,index++){
      const l=clean(inL?.[i]??0),r=clean(inR?.[i]??0),peak=Math.max(Math.abs(l),Math.abs(r));
      const dl=left[pos],dr=right[pos];left[pos]=l;right[pos]=r;pos=(pos+1)%n;
      while(head!==tail&&indices[head]<index-n)head=next(head);
      while(head!==tail&&peaks[prev(tail)]<=peak)tail=prev(tail);
      peaks[tail]=peak;indices[tail]=index;tail=next(tail);
      const target=Math.min(1,MONITOR_CEILING/Math.max(1e-12,peaks[head]));
      gain+=(target-gain)*(target<gain?attack:release);
      // Exact sample guard is a linked gain reduction, NOT sample-by-sample clipping.
      const applied=Math.min(gain,MONITOR_CEILING/Math.max(1e-12,Math.abs(dl),Math.abs(dr)));
      minGain=Math.min(minGain,applied);
      outL[i]=dl*applied;outR[i]=dr*applied;
    }
  }
  return {process,get reductionDb(){return -20*Math.log10(Math.max(1e-12,minGain));}};
}

// Soft overload guard for the legacy mono diagnostic graph and non-WebAudio
// contract stubs. The live routing engine always uses the linked DSP above.
export function monitorGuardCurve(){
  const knee=.7;
  return Float32Array.from({length:4097},(_,i)=>{
    const x=2*i/4096-1,a=Math.abs(x);
    return Math.sign(x)*(a<=knee?a:knee+(MONITOR_CEILING-knee)*Math.tanh((a-knee)/(MONITOR_CEILING-knee)));
  });
}
