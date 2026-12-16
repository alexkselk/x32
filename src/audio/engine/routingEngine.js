import { createAudioEngine } from './audioEngine.js';
import { compileRoutingPlan, DEFAULT_ROUTING_OPTIONS, LISTEN_TARGETS, ROUTING_SCOPE } from './routingPlan.js';
import { createRoutingGraph } from './routingGraph.js';
import { inputPorts } from '../../core/routing/model.js';

export function createRoutingAudioEngine(config){
  let options={...DEFAULT_ROUTING_OPTIONS};
  const engine=createAudioEngine({...config,scope:ROUTING_SCOPE,createGraph:createRoutingGraph,compilePlan:state=>compileRoutingPlan(state,options)});
  return Object.freeze({...engine,getRoutingOptions:()=>({...options}),
    configure(patch){
      const next={...options,...patch};
      if(!inputPorts.includes(next.testPort)||!LISTEN_TARGETS.includes(next.listenTarget))return false;
      options={testPort:next.testPort,listenTarget:next.listenTarget};
      return engine.refreshPlan();
    },
  });
}
