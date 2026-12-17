import { createModeBuffers } from '../sources/virtualSources.js';
import { measureSamples } from '../dsp/levels.js';
import { MAX_LISTEN_GAIN, TEST_SIGNAL, TAP_IDS, isListenLevel } from './testPath.js';
import { METER_WINDOW, SMOOTH_SECONDS } from './testGraph.js';

import { monitorGuardCurve, monitorLookaheadSamples } from '../dsp/monitorLimiter.js';
export const MAX_DEMO_LISTEN_GAIN=MAX_LISTEN_GAIN; // same monitor gain for all sources
const shape=monitorGuardCurve();
// The worklet must be registered before any graph is materialized. Node tests use
// bypassed stages only, with the explicit contract-stub fallback.
const prepared=new WeakSet();
export async function prepareRoutingContext(context){
  if(!context.audioWorklet||typeof globalThis.AudioWorkletNode!=='function')throw new Error('Для обработки каналов нужен AudioWorklet (HTTPS и современный браузер).');
  if(!prepared.has(context)){await context.audioWorklet.addModule(new URL('../dsp/channelWorklet.js?v=07.9',import.meta.url));prepared.add(context);}
}
const topology=plan=>JSON.stringify([plan.nodes,plan.edges.map(e=>[e.from,e.to]),plan.meters,plan.spectrum,plan.output,plan.sourceMode,plan.multitrackVersion,plan.sourcePorts,Object.entries(plan.effects??{}).map(([id,e])=>[id,e.kind])]);
export function createRoutingGraph(context,getMultitrack=()=>null){
  let nodes=[],sources=[],active=false,disposed=false,key=null,edgeGains=[],volumeGains=[],values=[],meters={},readyAt=Infinity,delay=0;
  const buffers=new Map();let mode=null,bankVersion=null,epoch=null,stages=new Map(),selectedChannel=null,spectrumNode=null,spectrumReadyAt=Infinity;
  const make=fn=>{const n=fn();nodes.push(n);return n;};
  const gain=(v=1)=>{const n=make(()=>context.createGain());n.gain.value=v;n.channelCount=1;n.channelCountMode='explicit';return n;};
  const clear=()=>{
    for(const source of sources){try{source.stop();}catch{}}
    for(const n of nodes.reverse()){try{n.disconnect();}catch{}}
    for(const stage of stages.values()){if(stage.node.port){stage.node.port.postMessage({dispose:true});stage.node.port.close();}}stages.clear();
    nodes=[];sources=[];edgeGains=[];volumeGains=[];values=[];meters={};key=null;spectrumNode=null;spectrumReadyAt=Infinity;
  };
  function meter(id,from,outputIndex=0){
    const n=make(()=>context.createAnalyser());n.fftSize=METER_WINDOW;n.channelCount=1;n.channelCountMode='explicit';
    from.connect(n,outputIndex);meters[id]={node:n,samples:new Float32Array(METER_WINDOW)};
    return n;
  }
  function rebuild(plan){
    clear();const map=new Map();
    for(const {id,delay:seconds} of plan.nodes){
      const effect=plan.effects?.[id];
      if(effect){
        let n;
        if(effect.kind==='gain') n=gain(effect.config.value);
        else if(prepared.has(context)){
          n=make(()=>new AudioWorkletNode(context,'x32-channel-stage',{numberOfInputs:1,numberOfOutputs:1,outputChannelCount:[1],channelCount:1,channelCountMode:'explicit',processorOptions:effect}));
        }else{
          if(context.audioWorklet||effect.config.enabled)throw new Error('AudioWorklet not prepared');
          n=gain(); // bypass-only Node contract stub
        }
        const stage={node:n,kind:effect.kind,config:JSON.stringify(effect.config),reduction:null,detectorDb:null,appliedGainDb:null,error:false};stages.set(id,stage);
        if(n.port)n.onprocessorerror=()=>{stage.error=true;};
        if(n.port)n.port.onmessage=e=>{
          if(Number.isFinite(e.data?.gainReductionDb))stage.reduction=e.data.gainReductionDb;
          stage.detectorDb=Number.isFinite(e.data?.detectorDb)?e.data.detectorDb:null;
          stage.appliedGainDb=Number.isFinite(e.data?.appliedGainDb)?e.data.appliedGainDb:null;
        };
        map.set(id,n);
      }else if(seconds){const n=make(()=>context.createDelay(.5));n.delayTime.value=seconds;map.set(id,n);}
      else map.set(id,gain());
    }
    for(const edge of plan.edges){
      const n=gain(0);map.get(edge.from).connect(n);n.connect(map.get(edge.to));edgeGains.push(n);
    }
    const nextMode=plan.sourceMode??'sine';
    if(mode!==nextMode||bankVersion!==plan.multitrackVersion){mode=nextMode;bankVersion=plan.multitrackVersion;epoch=null;}
    if(mode==='sine'){
      const oscillator=make(()=>context.createOscillator());oscillator.type='sine';oscillator.frequency.value=TEST_SIGNAL.frequencyHz;
      const amplitude=gain(TEST_SIGNAL.peak);oscillator.connect(amplitude);amplitude.connect(map.get(plan.testPort));sources.push(oscillator);
    }else if(mode==='jazz'){
      const bank=getMultitrack();
      if(!bank||bank.tracks.length!==plan.sourcePorts.length)throw new Error('Мультитрек не загружен');
      plan.sourcePorts.forEach((port,i)=>{
        const source=make(()=>context.createBufferSource());source.buffer=bank.tracks[i].buffer;
        source.loop=true;source.loopEnd=bank.loopSeconds;source.connect(map.get(port));sources.push(source);
      });
    }else{
      if(!buffers.has(mode))buffers.set(mode,createModeBuffers(context,mode));
      const bank=buffers.get(mode);
      plan.sourcePorts.forEach((port,i)=>{
        const source=make(()=>context.createBufferSource());source.buffer=bank[i];source.loop=true;
        source.connect(map.get(port));sources.push(source);
      });
    }
    for(const [id,from] of Object.entries(plan.meters))meter(id,map.get(from));
    if(plan.spectrum&&map.has(plan.spectrum)){
      spectrumNode=make(()=>context.createAnalyser());spectrumNode.fftSize=8192;spectrumNode.smoothingTimeConstant=.72;
      spectrumNode.channelCount=1;spectrumNode.channelCountMode='explicit';
      map.get(plan.spectrum).connect(spectrumNode);
      spectrumReadyAt=context.currentTime+spectrumNode.fftSize/context.sampleRate;
    }
    const merger=make(()=>context.createChannelMerger(2));
    if(prepared.has(context)){
      const limiter=make(()=>new AudioWorkletNode(context,'x32-monitor-limiter',{
        numberOfInputs:2,numberOfOutputs:2,outputChannelCount:[1,1],channelCount:1,channelCountMode:'explicit'
      }));
      const stage={node:limiter,kind:'monitorLimiter',config:'',reduction:null,error:false};
      stages.set('monitor:limiter',stage);
      limiter.onprocessorerror=()=>{stage.error=true;};
      limiter.port.onmessage=e=>{if(Number.isFinite(e.data?.gainReductionDb))stage.reduction=e.data.gainReductionDb;};
      plan.output.forEach((id,i)=>{
        const v=gain(0);map.get(id).connect(v);v.connect(limiter,0,i);volumeGains.push(v);
        if(i===0)meter(TAP_IDS.output,limiter,0).connect(merger,0,0);
        else limiter.connect(merger,1,1);
      });
    }else{
      if(context.audioWorklet)throw new Error('AudioWorklet not prepared');
      // Bypass-only Node graph contract stubs; no browser playback uses this branch.
      plan.output.forEach((id,i)=>{
        const v=gain(0),limit=make(()=>context.createWaveShaper());limit.curve=shape;limit.oversample='none';
        map.get(id).connect(v);v.connect(limit);
        const output=i===0?meter(TAP_IDS.output,limit):limit;
        output.connect(merger,0,i);volumeGains.push(v);
      });
    }
    merger.connect(context.destination);
    delay=Math.max(0,...plan.nodes.map(n=>n.delay))+(prepared.has(context)?monitorLookaheadSamples(context.sampleRate)/context.sampleRate:0);
    if(active)startSources();
  }
  function startSources(){
    const now=context.currentTime;
    if(epoch===null)epoch=now;
    // Keep a shared musical phase across route/monitor rebuilds.
    for(const source of sources){
      if(mode==='sine')source.start(now);
      else{const duration=source.loopEnd||source.buffer.duration;source.start(now,((now-epoch)%duration+duration)%duration);}
    }
  }
  function apply(plan,level,{immediate=false}={}){
    if(disposed||!isListenLevel(level))throw new Error('Invalid graph or listen level');
    const nextKey=topology(plan),changedTopology=key!==nextKey;
    try{
      if(changedTopology){rebuild(plan);key=nextKey;}
      const next=[...plan.edges.map(e=>e.gain),...volumeGains.map(()=>MAX_LISTEN_GAIN*level)];
      if(next.some(v=>!Number.isFinite(v)||v<0||v>10**.5))throw new Error('Unsafe gain');
      let changed=changedTopology;const now=context.currentTime;
      selectedChannel=plan.selectedChannel;
      for(const [id,e] of Object.entries(plan.effects??{})){
        const stage=stages.get(id),config=JSON.stringify(e.config);if(stage.config===config)continue;
        changed=true;stage.config=config;stage.reduction=null;stage.detectorDb=null;stage.appliedGainDb=null;
        if(e.kind==='gain'){
          const p=stage.node.gain;
          if(immediate){p.cancelScheduledValues(now);p.setValueAtTime(e.config.value,now);}
          else{if(p.cancelAndHoldAtTime)p.cancelAndHoldAtTime(now);else{const v=p.value;p.cancelScheduledValues(now);p.setValueAtTime(v,now);}p.linearRampToValueAtTime(e.config.value,now+SMOOTH_SECONDS);}
        }else if(stage.node.port)stage.node.port.postMessage(e.config);
        else if(e.config.enabled)throw new Error('AudioWorklet not prepared');
      }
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
    measure({spectrum=false}={}){
      if(!this.isReady())return null;
      if([...stages.values()].some(s=>s.error))throw new Error('Ошибка DSP AudioWorklet');
      const out={};
      for(const [id,m] of Object.entries(meters)){m.node.getFloatTimeDomainData(m.samples);const v=measureSamples(m.samples);if(!v)return null;out[id]=v;}
      for(const kind of ['gate','dynamics']){
        const stage=stages.get(selectedChannel+'/mono/'+kind);
        if(stage?.reduction!==null&&stage?.reduction!==undefined)out['processing:'+kind]={gainReductionDb:stage.reduction,channelId:selectedChannel,detectorDb:stage.detectorDb,appliedGainDb:stage.appliedGainDb};
      }
      if(spectrum&&spectrumNode?.getFloatFrequencyData&&context.currentTime>=spectrumReadyAt){
        const valuesDb=new Float32Array(spectrumNode.frequencyBinCount);spectrumNode.getFloatFrequencyData(valuesDb);
        out['processing:rta']={channelId:selectedChannel,binHz:context.sampleRate/spectrumNode.fftSize,valuesDb};
      }
      const limiter=stages.get('monitor:limiter');
      if(limiter?.reduction!=null)out['monitor:limiter']={gainReductionDb:limiter.reduction};
      return out;
    },
    dispose(){if(!disposed){disposed=true;clear();buffers.clear();}},
  });
}
