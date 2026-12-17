import { fxConfig } from '../dsp/fxDSP.js';
import { stageConfig } from '../dsp/channelDSP.js';
import { surfaceChannelIds,surfaceMeterId } from '../../core/selectors/surface.js';
import { SOURCE_MODES, sourcePortsFor } from '../sources/virtualSources.js';
import { CHANNELS, PORTS, pad } from '../../core/registry/entities.js';
import { resolveChannelSource, digitalSource, findRoutingCycle, inputPorts, effectiveSendDb, effectiveSendTap } from '../../core/routing/model.js';
import { linkedPair, stereoSide, stereoBalance, monoPan } from '../../core/routing/stereo.js';
import { selectEffectiveMute } from '../../core/selectors/bindings.js';
import { dbToGain } from '../dsp/levels.js';
import { TAP_IDS } from './testPath.js';

export const ROUTING_SCOPE='routing-stage04';
export const LISTEN_TARGETS=Object.freeze(['main:LR',...CHANNELS.filter(c=>['bus','matrix','main'].includes(c.type)&&c.signalChannels===1).map(c=>c.id),...PORTS.filter(p=>p.direction==='output'&&p.signalChannels===1).map(p=>p.id)]);
export const DEFAULT_ROUTING_OPTIONS=Object.freeze({testPort:'port:local-in:01',listenTarget:'main:LR',sourceMode:'sine'});
const pre=(id,component='mono')=>`${id}/${component}/pre`;
const post=(id,component='mono')=>`${id}/${component}/post`;
const raw=id=>`${id}/raw`;
const beforeEq=(id,component='mono')=>`${id}/${component}/pre-eq`;
const afterEq=(id,component='mono')=>`${id}/${component}/post-eq`;
const monoSources=CHANNELS.filter(c=>['input','aux','fxReturn','bus','matrix','main'].includes(c.type)&&c.signalChannels===1);
const inputs=monoSources.filter(c=>['input','aux','fxReturn'].includes(c.type));
// The complete logical graph is compiled; browser materializes only upstream nodes
// of the chosen monitor and meters. All virtual transport ports remain independent.
export function compileRoutingPlan(state,options=DEFAULT_ROUTING_OPTIONS){
  const {testPort,listenTarget,sourceMode='sine',surfaceMeters=false,multitrackCount=0,multitrackVersion=0,monitorSolo=false,soloIds=[]}=options;
  if(!SOURCE_MODES.includes(sourceMode))throw new Error('Invalid source mode');
  const sourcePorts=sourcePortsFor(sourceMode,testPort,multitrackCount);
  if(!inputPorts.includes(testPort)||!LISTEN_TARGETS.includes(listenTarget))throw new Error('Invalid virtual test source/monitor');
  const cycle=findRoutingCycle(state);if(cycle)throw new Error('Routing cycle: '+cycle.join(' → '));
  const c=state.console,r=c.routing;
  const nodes=new Map(),edges=[],effects={};
  const node=(id,delay=0)=>{if(!nodes.has(id))nodes.set(id,{id,delay});return id;};
  const link=(from,to,gain=1)=>{node(from);node(to);edges.push({from,to,gain});};
  const volume=id=>dbToGain(c.channels[id].parameters['channel.faderDb']);
  const mute=id=>selectEffectiveMute(state,id).muted?0:1;
  const stage=(id,kind,config)=>{node(id);effects[id]={kind,config};return id;};
  const gainStage=(id,value)=>stage(id,'gain',{value});
  for(const port of inputPorts){node(port);const ha=c.headAmps[port];if(ha)gainStage(port,dbToGain(ha.parameters['headAmp.gainDb']));}
  node('off');node('monitor:L');node('monitor:R');node('talkback');
  function processChannel(ch,component='mono',input=raw(ch.id)){
    const id=ch.id,p=c.channels[id].parameters;
    let last=input;
    function next(name,kind,config){const n=stage(id+'/'+component+'/'+name,kind,config);link(last,n);last=n;}
    if(ch.type==='input'){
      next('trim','gain',{value:dbToGain(p['channel.trimDb'])*(p['channel.polarityInverted']?-1:1)});
      next('hpf','hpf',stageConfig(p,'hpf'));next('gate','gate',stageConfig(p,'gate'));
      if(p['dynamics.position']==='pre-eq')next('dynamics','dynamics',stageConfig(p,'dynamics'));
    }
    if(ch.type==='matrix')next('polarity','gain',{value:p['channel.matrixPolarityInverted']?-1:1});
    link(last,beforeEq(id,component));last=beforeEq(id,component);
    next('eq','eq',stageConfig(p,'eq'));
    link(last,afterEq(id,component));last=afterEq(id,component);
    if(ch.type==='input'&&p['dynamics.position']==='post-eq')next('dynamics','dynamics',stageConfig(p,'dynamics'));
    link(last,pre(id,component));link(pre(id,component),post(id,component),volume(id)*mute(id));
  }
  for(const ch of monoSources)processChannel(ch);
  const fxMeters={};
  for(const [id,route] of Object.entries(r.fxInputRoutes)){
    const p=c.fx[id].parameters;
    for(const side of ['L','R']){
      const input=id+'/'+side+'/in',wet=id+'/'+side+'/wet',source=route[side],config=fxConfig(p,side);
      node(input);node(wet);
      link(source==='off'?'off':post(source),input);
      if(config.enabled){stage(wet,'fx',config);link(input,wet);}
      // Inactive slot: no wet signal, no dry bypass, and no feedback path.
      if(surfaceMeters){fxMeters['fx-in:'+id+':'+side]=input;fxMeters['fx-out:'+id+':'+side]=wet;}
    }
  }
  for(const ch of inputs){
    const a=resolveChannelSource(state,ch.id);
    const from=a.sourceId.startsWith('bus:')?post(a.sourceId):a.sourceId.startsWith('fx:')?a.sourceId+'/'+a.component+'/wet':a.sourceId;
    link(from,raw(ch.id));
  }
  const sendMeters={};
  for(const s of Object.values(c.sends)){
    const p=s.parameters;
    const level=effectiveSendDb(s);
    const metered=surfaceMeters&&(s.sourceId===state.session.selectedChannelId||(s.type==='matrixSend'&&s.destinationId===state.session.selectedChannelId));
    if(level==='-inf'&&!metered)continue;
    const source=s.sourceId,tap=effectiveSendTap(s);
    // Channel mute gates every send in this explicitly provisional teaching profile.
    const gain=dbToGain(level)*(p['send.muted']?0:1)*(tap==='post-fader'?1:mute(source));
    const dest=raw(s.destinationId),sendNode=metered?'meter:'+s.id:dest;
    if(metered){node(sendNode);sendMeters[s.id]=sendNode;if(level!=='-inf')link(sendNode,dest);}
    const destinationPair=linkedPair(state,s.destinationId),sourcePair=linkedPair(state,source);
    const destSide=destinationPair?stereoSide(s.destinationId):null;
    const pan=p['send.pan']??0;
    if(source==='main:LR'){
      const mainTap=side=>tap==='post-fader'?post(source,side):pre(source,side);
      if(destSide)link(mainTap(destSide),sendNode,gain*stereoBalance(pan,destSide));
      // Mono matrix continues to use the documented fold-down.
      else for(const side of ['L','R'])link(mainTap(side),sendNode,gain*.5);
    }else{
      const from=tap==='post-fader'?post(source):tap==='pre-eq'?beforeEq(source):tap==='post-eq'?afterEq(source):pre(source);
      if(!destSide)link(from,sendNode,gain); // discrete inputs sum in a mono destination
      else if(sourcePair){
        // No L-to-R/R-to-L crossfeed: two independent stereo signal paths.
        if(stereoSide(source)===destSide)link(from,sendNode,gain*stereoBalance(pan,destSide));
      }else link(from,sendNode,gain*monoPan(pan,destSide));
    }
  }
  for(const side of ['L','R']){
    processChannel({id:'main:LR',type:'main'},side,`main:LR/${side}/raw`);
  }
  for(const ch of monoSources.filter(c=>['input','aux','fxReturn','bus'].includes(c.type))){
    const p=c.channels[ch.id].parameters,theta=Math.PI*(p['channel.pan']+1)/4;
    if(p['channel.monoAssign']&&p['channel.monoLevelDb']!=='-inf')link(post(ch.id),raw('main:C'),dbToGain(p['channel.monoLevelDb']));
    if(!p['channel.mainAssign'])continue;
    if(linkedPair(state,ch.id)){
      const side=stereoSide(ch.id);
      link(post(ch.id),'main:LR/'+side+'/raw',stereoBalance(p['channel.pan'],side));
    }else{
      link(post(ch.id),'main:LR/L/raw',Math.cos(theta));
      link(post(ch.id),'main:LR/R/raw',Math.sin(theta));
    }
  }
  function outputSignal(a){
    const id=a.sourceId;
    if(id==='off'||id==='talkback')return id;
    if(id==='monitor')return 'monitor:'+a.component;
    if(a.tap==='input')return id==='main:LR'?`main:LR/${a.component}/raw`:raw(id);
    return a.tap==='post-fader'?post(id,a.component):a.tap==='pre-eq'?beforeEq(id,a.component):pre(id,a.component);
  }
  for(const assignments of [r.outputAssignments,r.auxAssignments,r.p16Assignments]){
    for(const [id,a] of Object.entries(assignments)){
      node(id,a.delayEnabled?a.delayMs/1000:0);
      link(outputSignal(a),id);
    }
  }
  for(const [id,out] of Object.entries(r.xlrPatch))link(out,id);
  for(const [family,blocks] of Object.entries(r.digitalBlocks)){
    for(let i=1;i<=Object.keys(blocks).length*8;i++)link(digitalSource(r,family,i),`port:${family}:${pad(i)}`);
  }
  const selected=state.session.selectedChannelId;
  const channel=selected==='main:LR'?'main:LR':selected,comp=selected==='main:LR'?'L':'mono';
  const spectrum=afterEq(channel,comp);
  const meters={
    [TAP_IDS.input]:beforeEq(channel,comp),
    [TAP_IDS.channel]:post(channel,comp),
    [TAP_IDS.main]:post('main:LR','L'),
  };
  if(surfaceMeters){
    Object.assign(meters,sendMeters,fxMeters);
    for(const id of surfaceChannelIds(state))meters[surfaceMeterId(id)]=post(id);
    for(const side of ['L','R'])meters[surfaceMeterId('main:LR',side)]=post('main:LR',side);
  }
  const monoListen=c.channels[listenTarget]?post(listenTarget):listenTarget;
  const listenPair=linkedPair(state,listenTarget);
  const normalOutput=listenTarget==='main:LR'?[post('main:LR','L'),post('main:LR','R')]:listenPair?listenPair.map(id=>post(id)):[monoListen,monoListen];
  let output=normalOutput;
  if(monitorSolo){
    const active=new Set(soloIds.filter(id=>Object.hasOwn(c.channels,id)).flatMap(id=>linkedPair(state,id)??[id]));
    output=['L','R'].map(side=>node('listen:solo:'+side));
    // Keep every AFL tap connected at zero gain when inactive. Toggling SOLO
    // only changes gains, not topology, source playback, or DSP state.
    for(const [i,side] of ['L','R'].entries()){
      const dest=output[i],normal='listen:normal:'+side;
      link(normalOutput[i],normal);link(normal,dest,active.size?0:1);
      link(post('main:LR',side),dest,active.has('main:LR')?1:0);
      for(const ch of monoSources){
        const id=ch.id,pan=c.channels[id].parameters['channel.pan']??0;
        const gain=linkedPair(state,id)?(stereoSide(id)===side?stereoBalance(pan,side):0):monoPan(pan,side);
        link(post(id),dest,active.has(id)?gain:0);
      }
    }
  }
  // Pull the transitive dependencies of meters and outputs, excluding zero gains
  // only at materialization time? Keep zero edges for smooth parameter changes.
  const incoming=new Map();
  for(const e of edges){if(!incoming.has(e.to))incoming.set(e.to,[]);incoming.get(e.to).push(e);}
  const keep=new Set(sourcePorts);
  function visit(id){if(keep.has(id)&&!sourcePorts.includes(id))return;keep.add(id);for(const e of incoming.get(id)??[])if(!keep.has(e.from))visit(e.from);}
  for(const id of [...Object.values(meters),spectrum,...output])visit(id);
  const materialNodes=[...nodes.values()].filter(n=>keep.has(n.id));
  const materialEdges=edges.filter(e=>keep.has(e.from)&&keep.has(e.to));
  const materialEffects=Object.fromEntries(Object.entries(effects).filter(([id])=>keep.has(id)));
  return {effects:materialEffects,selectedChannel:channel,nodes:materialNodes,edges:materialEdges,meters,spectrum,output,testPort,listenTarget,sourceMode,sourcePorts,multitrackVersion:sourceMode==='jazz'?multitrackVersion:0,
    totalNodes:nodes.size,totalEdges:edges.length};
}
