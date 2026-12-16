import { createModeBuffers } from '../sources/virtualSources.js';
import { measureSamples } from '../dsp/levels.js';
import { MAX_LISTEN_GAIN, OUTPUT_PEAK_CEILING, TEST_SIGNAL, TAP_IDS, isListenLevel } from './testPath.js';
import { METER_WINDOW, SMOOTH_SECONDS } from './testGraph.js';

export const MAX_DEMO_LISTEN_GAIN=.20; // same final sample ceiling; louder monitor for musical stems
const shape=Float32Array.from({length:4097},(_,i)=>Math.max(-OUTPUT_PEAK_CEILING,Math.min(OUTPUT_PEAK_CEILING,2*i/4096-1)));
const topology=plan=>JSON.stringify([plan.nodes,plan.edges.map(e=>[e.from,e.to]),plan.meters,plan.output,plan.sourceMode,plan.sourcePorts]);
export function createRoutingGraph(context){
  let nodes=[],sources=[],active=false,disposed=false,key=null,edgeGains=[],volumeGains=[],values=[],meters={},readyAt=Infinity,delay=0;
  const buffers=new Map();let mode=null,epoch=null;
  const make=fn=>{const n=fn();nodes.push(n);return n;};
  const gain=(v=1)=>{const n=make(()=>context.createGain());n.gain.value=v;n.channelCount=1;n.channelCountMode='explicit';return n;};
  const clear=()=>{
    for(const source of sources){try{source.stop();}catch{}}
    for(const n of nodes.reverse()){try{n.disconnect();}catch{}}
    nodes=[];sources=[];edgeGains=[];volumeGains=[];values=[];meters={};key=null;
  };
  function meter(id,from){
    const n=make(()=>context.createAnalyser());n.fftSize=METER_WINDOW;n.channelCount=1;n.channelCountMode='explicit';
    from.connect(n);meters[id]={node:n,samples:new Float32Array(METER_WINDOW)};
    return n;
  }
  function rebuild(plan){
    clear();const map=new Map();
    for(const {id,delay:seconds} of plan.nodes){
      if(seconds){const n=make(()=>context.createDelay(.5));n.delayTime.value=seconds;map.set(id,n);}
      else map.set(id,gain());
    }
    for(const edge of plan.edges){
      const n=gain(0);map.get(edge.from).connect(n);n.connect(map.get(edge.to));edgeGains.push(n);
    }
    const nextMode=plan.sourceMode??'sine';
    if(mode!==nextMode){mode=nextMode;epoch=null;}
    if(mode==='sine'){
      const oscillator=make(()=>context.createOscillator());oscillator.type='sine';oscillator.frequency.value=TEST_SIGNAL.frequencyHz;
      const amplitude=gain(TEST_SIGNAL.peak);oscillator.connect(amplitude);amplitude.connect(map.get(plan.testPort));sources.push(oscillator);
    }else{
      if(!buffers.has(mode))buffers.set(mode,createModeBuffers(context,mode));
      const bank=buffers.get(mode);
      plan.sourcePorts.forEach((port,i)=>{
        const source=make(()=>context.createBufferSource());source.buffer=bank[i];source.loop=true;
        source.connect(map.get(port));sources.push(source);
      });
    }
    for(const [id,from] of Object.entries(plan.meters))meter(id,map.get(from));
    const merger=make(()=>context.createChannelMerger(2));
    plan.output.forEach((id,i)=>{
      const v=gain(0),limit=make(()=>context.createWaveShaper());limit.curve=shape;limit.oversample='none';
      map.get(id).connect(v);v.connect(limit);
      const output=i===0?meter(TAP_IDS.output,limit):limit;
      output.connect(merger,0,i);volumeGains.push(v);
    });
    merger.connect(context.destination);
    delay=Math.max(0,...plan.nodes.map(n=>n.delay)); // current graph has at most one programmed output delay in any path
    if(active)startSources();
  }
  function startSources(){
    const now=context.currentTime;
    if(epoch===null)epoch=now;
    // Keep a shared musical phase across route/monitor rebuilds.
    for(const source of sources){
      if(mode==='sine')source.start(now);
      else source.start(now,((now-epoch)%source.buffer.duration+source.buffer.duration)%source.buffer.duration);
    }
  }
  function apply(plan,level,{immediate=false}={}){
    if(disposed||!isListenLevel(level))throw new Error('Invalid graph or listen level');
    const nextKey=topology(plan),changedTopology=key!==nextKey;
    try{
      if(changedTopology){rebuild(plan);key=nextKey;}
      const next=[...plan.edges.map(e=>e.gain),...volumeGains.map(()=>(plan.sourceMode==='demo'?MAX_DEMO_LISTEN_GAIN:MAX_LISTEN_GAIN)*level)];
      if(next.some(v=>!Number.isFinite(v)||v<0||v>10**.5))throw new Error('Unsafe gain');
      let changed=changedTopology;const now=context.currentTime;
      [...edgeGains,...volumeGains].forEach((n,i)=>{
        if(values[i]===next[i])return;
        changed=true;const p=n.gain;
        if(immediate){p.cancelScheduledValues(now);p.setValueAtTime(next[i],now);}
        else{
          if(typeof p.cancelAndHoldAtTime==='function')p.cancelAndHoldAtTime(now);
          else{const current=p.value;p.cancelScheduledValues(now);p.setValueAtTime(current,now);}
          p.linearRampToValueAtTime(next[i],now+SMOOTH_SECONDS);
        }
      });
      values=next;
      if(changed)readyAt=now+(immediate?0:SMOOTH_SECONDS)+delay+(METER_WINDOW+256)/context.sampleRate;
      return {changed,readyAt};
    }catch(error){clear();throw error;}
  }
  return Object.freeze({
    apply,start(){
      if(disposed||!sources.length)throw new Error('Graph not configured');
      if(!active){active=true;startSources();}
      readyAt=Math.max(readyAt,context.currentTime+delay+(METER_WINDOW+256)/context.sampleRate);
    },
    isReady(){return active&&!disposed&&key!==null&&context.currentTime>=readyAt;},
    measure(){
      if(!this.isReady())return null;
      const out={};
      for(const [id,m] of Object.entries(meters)){m.node.getFloatTimeDomainData(m.samples);const v=measureSamples(m.samples);if(!v)return null;out[id]=v;}
      return out;
    },
    dispose(){if(!disposed){disposed=true;clear();buffers.clear();}},
  });
}
