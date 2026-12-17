import { SOURCE_MODES } from '../sources/virtualSources.js';
import { createAudioEngine } from './audioEngine.js';
import { compileRoutingPlan, DEFAULT_ROUTING_OPTIONS, LISTEN_TARGETS, ROUTING_SCOPE } from './routingPlan.js';
import { createRoutingGraph, prepareRoutingContext } from './routingGraph.js';
import { inputPorts } from '../../core/routing/model.js';

export function createRoutingAudioEngine(config){
  let options={...DEFAULT_ROUTING_OPTIONS,surfaceMeters:true,monitorSolo:true,soloIds:[]},multitrack=null,version=0,tracks=null;
  const engine=createAudioEngine({...config,scope:ROUTING_SCOPE,createGraph:context=>createRoutingGraph(context,()=>multitrack),prepareContext:prepareRoutingContext,compilePlan:state=>compileRoutingPlan(state,{...options,multitrackCount:multitrack?.tracks.length??0,multitrackVersion:version})});
  return Object.freeze({...engine,getRoutingOptions:()=>({...options,soloIds:[...options.soloIds]}),
    getMultitrackTracks:()=>tracks,
    getMultitrackInfo:()=>multitrack?{title:multitrack.title,loopSeconds:multitrack.loopSeconds,fileCount:multitrack.fileCount}:null,
    installMultitrack(bank){
      if(!bank||!Array.isArray(bank.tracks)||bank.tracks.length<1||bank.tracks.length>32||
        !Number.isFinite(bank.loopSeconds)||bank.loopSeconds<=0||bank.tracks.some(t=>t.buffer?.numberOfChannels!==1||t.buffer.duration+1e-6<bank.loopSeconds))return false;
      multitrack=bank;version++;
      tracks=bank.tracks.map(({buffer,...metadata})=>metadata);
      options={...options,sourceMode:'jazz'};
      return engine.refreshPlan();
    },
    configure(patch){
      const next={...options,...patch};
      if(!inputPorts.includes(next.testPort)||!LISTEN_TARGETS.includes(next.listenTarget)||!SOURCE_MODES.includes(next.sourceMode)||(next.sourceMode==='jazz'&&!multitrack))return false;
      if(!Array.isArray(next.soloIds)||next.soloIds.some(id=>!Object.hasOwn(config.store.getState().console.channels,id)))return false;
      options={testPort:next.testPort,listenTarget:next.listenTarget,sourceMode:next.sourceMode,surfaceMeters:true,monitorSolo:true,soloIds:[...new Set(next.soloIds)].sort()};
      return engine.refreshPlan();
    },
  });
}
