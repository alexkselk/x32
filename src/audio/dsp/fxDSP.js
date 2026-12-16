// Original teaching algorithms; not replicas of the hardware's proprietary DSP.
// All output is wet. Delay feedback stays within a bounded local DSP loop.
const clamp=(v,min,max)=>Math.max(min,Math.min(max,v));
const alpha=(hz,rate)=>1-Math.exp(-2*Math.PI*clamp(hz,10,rate*.45)/rate);
function ring(length){
  const data=new Float32Array(length);let i=0;
  return {read(samples){
    const t=i-clamp(samples,1,length-2),a=Math.floor(t),f=t-a;
    return data[(a+length)%length]*(1-f)+data[(a+1+length)%length]*f;
  },write(x){data[i]=x;i=(i+1)%length;},clear(){data.fill(0);i=0;}};
}
export function fxConfig(parameters,side){
  const p=parameters;
  return {enabled:p['fx.algorithm']!=='off',algorithm:p['fx.algorithm'],side,
    muted:p['fx.mute'+side],preDelayMs:p['fx.preDelayMs'],decaySec:p['fx.decaySec'],
    size:p['fx.size'],dampHz:p['fx.dampHz'],timeMs:p['fx.time'+side],
    feedback:p['fx.feedback'+side]/100,highCutHz:p['fx.highCutHz']};
}
export function createFxStage(rate,initial){
  let p=initial,wet=p.muted?0:1;
  // Controllers smooth in DSP time. Changing algorithm clears the old tail.
  const k=1-Math.exp(-1/(.02*rate));
  let time=p.timeMs*rate/1000,feedback=p.feedback,cut=alpha(p.highCutHz,rate),
    predelay=p.preDelayMs*rate/1000,size=p.size/100,decay=p.decaySec,damp=alpha(p.dampHz,rate);
  const delay=ring(Math.ceil(rate*3.1)+4),pre=ring(Math.ceil(rate*.23)+4);
  const times=p.side==='L'?[29.7,37.1,41.1,43.7,53.1,61.3]:[31.3,35.9,39.7,47.9,57.7,67.1];
  const combs=times.map(ms=>({ms,line:ring(Math.ceil(rate*.12)+4),filter:0,gain:0}));
  const diff=[p.side==='L'?5:6.1,p.side==='L'?1.7:2.3].map(ms=>({line:ring(Math.ceil(rate*.009)+4),samples:Math.max(1,ms*rate/1000)}));
  let filtered=0;
  function reset(){
    delay.clear();pre.clear();filtered=0;
    for(const c of combs){c.line.clear();c.filter=0;c.gain=0;}
    for(const d of diff)d.line.clear();
  }
  function configure(next){if(p.algorithm!==next.algorithm)reset();p=next;}
  function process(input,out){
    if(!p.enabled){out.fill(0);return;}
    const targetTime=p.timeMs*rate/1000,targetFeedback=p.feedback,targetCut=alpha(p.highCutHz,rate),
      targetPre=p.preDelayMs*rate/1000,targetSize=p.size/100,targetDecay=p.decaySec,targetDamp=alpha(p.dampHz,rate);
    // Recalculate the comb targets once per audio block, not per sample.
    for(const c of combs)c.gain=10**(-3*c.ms*.001*size/decay);
    for(let i=0;i<out.length;i++){
      const x=input?.[i]??0;let y=0;
      wet+=((p.muted?0:1)-wet)*k;
      if(p.algorithm==='stereo-delay'){
        time+=(targetTime-time)*k;feedback+=(targetFeedback-feedback)*k;cut+=(targetCut-cut)*k;
        y=delay.read(time);filtered+=cut*(y-filtered);
        delay.write(x+filtered*feedback);
      }else if(p.algorithm==='hall'){
        predelay+=(targetPre-predelay)*k;size+=(targetSize-size)*k;
        decay+=(targetDecay-decay)*k;damp+=(targetDamp-damp)*k;
        const delayed=predelay<1?x:pre.read(predelay);pre.write(x);
        let sum=0;
        for(const c of combs){
          const z=c.line.read(c.ms*size*rate/1000);
          c.filter+=damp*(z-c.filter);
          c.line.write(delayed+c.filter*c.gain);
          sum+=z;
        }
        y=sum/combs.length;
        // Two all-pass diffusion stages. Different lengths decorrelate L/R for mono input.
        for(const d of diff){const z=d.line.read(d.samples),v=z-.55*y;d.line.write(y+.55*v);y=v;}
      }
      out[i]=Number.isFinite(y)?y*wet:0;
    }
  }
  return {configure,process};
}
