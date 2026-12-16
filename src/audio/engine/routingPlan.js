import { surfaceChannelIds,surfaceMeterId } from '../../core/selectors/surface.js';
import { SOURCE_MODES, sourcePortsFor } from '../sources/virtualSources.js';
import { CHANNELS, PORTS, pad } from '../../core/registry/entities.js';
import { resolveChannelSource, digitalSource, findRoutingCycle, inputPorts } from '../../core/routing/model.js';
import { selectEffectiveMute } from '../../core/selectors/bindings.js';
import { dbToGain } from '../dsp/levels.js';
import { TAP_IDS } from './testPath.js';

export const ROUTING_SCOPE='routing-stage04';
export const LISTEN_TARGETS=Object.freeze(['main:LR',...PORTS.filter(p=>p.direction==='output'&&p.signalChannels===1).map(p=>p.id)]);
export const DEFAULT_ROUTING_OPTIONS=Object.freeze({testPort:'port:local-in:01',listenTarget:'main:LR',sourceMode:'sine'});
const pre=(id,component='mono')=>`${id}/${component}/pre`;
const post=(id,component='mono')=>`${id}/${component}/post`;
const raw=id=>`${id}/raw`;
const monoSources=CHANNELS.filter(c=>['input','aux','fxReturn','bus','matrix','main'].includes(c.type)&&c.signalChannels===1);
const inputs=monoSources.filter(c=>['input','aux','fxReturn'].includes(c.type));
// The complete logical graph is compiled; browser materializes only upstream nodes
// of the chosen monitor and meters. All virtual transport ports remain independent.
export function compileRoutingPlan(state,options=DEFAULT_ROUTING_OPTIONS){
  const {testPort,listenTarget,sourceMode='sine',surfaceMeters=false}=options;
  if(!SOURCE_MODES.includes(sourceMode))throw new Error('Invalid source mode');
  const sourcePorts=sourcePortsFor(sourceMode,testPort);
  if(!inputPorts.includes(testPort)||!LISTEN_TARGETS.includes(listenTarget))throw new Error('Invalid virtual test source/monitor');
  const cycle=findRoutingCycle(state);if(cycle)throw new Error('Routing cycle: '+cycle.join(' → '));
  const c=state.console,r=c.routing;
  const nodes=new Map(),edges=[];
  const node=(id,delay=0)=>{if(!nodes.has(id))nodes.set(id,{id,delay});return id;};
  const link=(from,to,gain=1)=>{node(from);node(to);edges.push({from,to,gain});};
  const volume=id=>dbToGain(c.channels[id].parameters['channel.faderDb']);
  const mute=id=>selectEffectiveMute(state,id).muted?0:1;
  for(const port of inputPorts)node(port);
  node('off');node('monitor:L');node('monitor:R');node('talkback');
  for(const ch of monoSources){
    const id=ch.id;node(raw(id));link(raw(id),pre(id));link(pre(id),post(id),volume(id)*mute(id));
  }
  for(const ch of inputs){
    const a=resolveChannelSource(state,ch.id);
    const from=a.sourceId.startsWith('bus:')?post(a.sourceId):a.sourceId.startsWith('fx:')?'off':a.sourceId;
    link(from,raw(ch.id));
  }
  for(const s of Object.values(c.sends)){
    const p=s.parameters;
    if(p['send.levelDb']==='-inf')continue;
    const source=s.sourceId, tap=p['send.tap'];
    // While EQ/insert are not implemented, their taps coincide with pre-fader.
    // Channel mute gates every send in this explicitly provisional teaching profile.
    const gain=dbToGain(p['send.levelDb'])*(p['send.muted']?0:1)*(tap==='post-fader'?1:mute(source));
    link(tap==='post-fader'?post(source):pre(source),raw(s.destinationId),gain);
  }
  for(const side of ['L','R']){
    node(pre('main:LR',side));link(pre('main:LR',side),post('main:LR',side),volume('main:LR')*mute('main:LR'));
  }
  for(const ch of monoSources.filter(c=>['input','aux','fxReturn','bus'].includes(c.type))){
    const p=c.channels[ch.id].parameters,theta=Math.PI*(p['channel.pan']+1)/4;
    if(!p['channel.mainAssign'])continue;
    const assign=1;
    link(post(ch.id),pre('main:LR','L'),assign*Math.cos(theta));
    link(post(ch.id),pre('main:LR','R'),assign*Math.sin(theta));
  }
  function outputSignal(a){
    const id=a.sourceId;
    if(id==='off'||id==='talkback')return id;
    if(id==='monitor')return 'monitor:'+a.component;
    if(a.tap==='input'&&id!=='main:LR')return raw(id);
    return a.tap==='post-fader'?post(id,a.component):pre(id,a.component);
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
  const meters={
    [TAP_IDS.input]:pre(channel,comp),
    [TAP_IDS.channel]:post(channel,comp),
    [TAP_IDS.main]:post('main:LR','L'),
  };
  if(surfaceMeters){
    for(const id of surfaceChannelIds(state))meters[surfaceMeterId(id)]=post(id);
    for(const side of ['L','R'])meters[surfaceMeterId('main:LR',side)]=post('main:LR',side);
  }
  const output=listenTarget==='main:LR'?[post('main:LR','L'),post('main:LR','R')]:[listenTarget,listenTarget];
  // Pull the transitive dependencies of meters and outputs, excluding zero gains
  // only at materialization time? Keep zero edges for smooth parameter changes.
  const incoming=new Map();
  for(const e of edges){if(!incoming.has(e.to))incoming.set(e.to,[]);incoming.get(e.to).push(e);}
  const keep=new Set(sourcePorts);
  function visit(id){if(keep.has(id)&&!sourcePorts.includes(id))return;keep.add(id);for(const e of incoming.get(id)??[])if(!keep.has(e.from))visit(e.from);}
  for(const id of [...Object.values(meters),...output])visit(id);
  const materialNodes=[...nodes.values()].filter(n=>keep.has(n.id));
  const materialEdges=edges.filter(e=>keep.has(e.from)&&keep.has(e.to));
  return {nodes:materialNodes,edges:materialEdges,meters,output,testPort,listenTarget,sourceMode,sourcePorts,
    totalNodes:nodes.size,totalEdges:edges.length};
}
