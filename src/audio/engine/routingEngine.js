import { SOURCE_MODES } from '../sources/virtualSources.js';
import { createAudioEngine } from './audioEngine.js';
import { compileRoutingPlan, DEFAULT_ROUTING_OPTIONS, LISTEN_TARGETS, ROUTING_SCOPE } from './routingPlan.js';
import { createRoutingGraph, prepareRoutingContext } from './routingGraph.js';
import { inputPorts } from '../../core/routing/model.js';

export function createRoutingAudioEngine(config){
  let options={...DEFAULT_ROUTING_OPTIONS,surfaceMeters:true};
  const engine=createAudioEngine({...config,scope:ROUTING_SCOPE,createGraph:createRoutingGraph,prepareContext:prepareRoutingContext,compilePlan:state=>compileRoutingPlan(state,options)});
  return Object.freeze({...engine,getRoutingOptions:()=>({...options}),
    configure(patch){
      const next={...options,...patch};
      if(!inputPorts.includes(next.testPort)||!LISTEN_TARGETS.includes(next.listenTarget)||!SOURCE_MODES.includes(next.sourceMode))return false;
      options={testPort:next.testPort,listenTarget:next.listenTarget,sourceMode:next.sourceMode,surfaceMeters:true};
      return engine.refreshPlan();
    },
  });
}
