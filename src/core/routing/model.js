import { CHANNELS, PORTS, ANALOG_OUT_IDS, pad } from '../registry/entities.js';

const seq = (n, f) => Array.from({length:n}, (_,i)=>f(i+1));
const channels = new Map(CHANNELS.map(c=>[c.id,c]));
const ports = new Map(PORTS.map(p=>[p.id,p]));
export const INPUT_BLOCKS = Object.freeze(['local-in','card-in','aes50-a-in','aes50-b-in'].flatMap(family=>
  seq(family.startsWith('aes50')?6:4, i=>`port:${family}:${pad(1+8*(i-1))}`)));
export const DIGITAL_BLOCKS = Object.freeze([...INPUT_BLOCKS,'out:01','out:09','port:p16-out:01','port:p16-out:09','aux-mon']);
export const XLR_BLOCKS = Object.freeze(seq(4,i=>`out:${pad(1+4*(i-1))}`));
export const AUX_REMAP = Object.freeze(['port:aux-in:01','port:local-in:01','port:card-in:01','port:aes50-a-in:01','port:aes50-b-in:01']);
export const OUTPUT_TAPS = Object.freeze(['input','pre-eq','pre-fader','post-fader']);
export const FX_INPUT_SOURCES = Object.freeze(['off',...CHANNELS.filter(c=>c.type==='bus').map(c=>c.id)]);
export const validFxInputRoute = value => value && Object.getPrototypeOf(value)===Object.prototype &&
  Object.keys(value).length===2 && ['L','R'].every(side=>Object.hasOwn(value,side)&&FX_INPUT_SOURCES.includes(value[side]));
export const FX_RETURN_IDS = Object.freeze(CHANNELS.filter(c=>c.type==='fxReturn').map(c=>c.id));
export function fxOutputDestinations(state,slot){
  const result={L:'off',R:'off'};
  for(const id of FX_RETURN_IDS){const a=state.console.routing.inputSources[id];if(a?.sourceId===slot)result[a.component]=id;}
  return result;
}
export const validFxOutputRoute = value => value && Object.getPrototypeOf(value)===Object.prototype &&
  Object.keys(value).length===2 && ['L','R'].every(side=>Object.hasOwn(value,side)&&(value[side]==='off'||FX_RETURN_IDS.includes(value[side]))) &&
  (value.L==='off'||value.L!==value.R);
export const INPUT_SIGNALS = Object.freeze(seq(32,i=>`signal:${pad(i)}`));
export const AUX_SIGNALS = Object.freeze(seq(4,i=>`aux-signal:${pad(i)}`));
export const AUX_OUT_IDS = Object.freeze([...seq(6,i=>`port:aux-out:${pad(i)}`),'port:aes-ebu-out:01','port:aes-ebu-out:02']);
export const P16_IDS = Object.freeze(seq(16,i=>`port:p16-out:${pad(i)}`));
export const DIGITAL_FAMILIES = Object.freeze({'card-out':4,'aes50-a-out':6,'aes50-b-out':6});
export const inputPorts = Object.freeze(PORTS.filter(p=>p.direction==='input'&&p.family!=='talkback').map(p=>p.id));
export const blockKeys = count => seq(count,i=>pad(1+8*(i-1)));
export const offsetId = (id, offset) => id.replace(/\d+$/, n=>pad(Number(n)+offset));
export const assignment = (sourceId='off',component='mono',tap='post-fader',delayMs=0,delayEnabled=false)=>({sourceId,component,tap,delayMs,delayEnabled});

export function initialRouting() {
  const inputSources = {};
  for(const c of CHANNELS.filter(c=>['input','aux','fxReturn'].includes(c.type))){
    const [,n,side]=c.id.split(':');
    inputSources[c.id] = c.type==='input'?{sourceId:`signal:${n}`,component:'mono'}:
      c.type==='aux'? {sourceId:Number(n)<=4?`aux-signal:${n}`:Number(n)<=6?`port:aux-in:${n}`:`port:usb-playback:${pad(Number(n)-6)}`,component:'mono'}:
      {sourceId:`fx:${n}`,component:side};
  }
  return {
    inputBlocks:Object.fromEntries(blockKeys(4).map(n=>[n,`port:local-in:${n}`])),
    auxRemap:AUX_REMAP[0],inputSources,
    outputAssignments:Object.fromEntries(ANALOG_OUT_IDS.map((id,i)=>[id,i<14?assignment(`bus:${pad(i+1)}`):assignment('main:LR',i===14?'L':'R')])),
    auxAssignments:Object.fromEntries(AUX_OUT_IDS.map(id=>[id,assignment()])),
    p16Assignments:Object.fromEntries(P16_IDS.map(id=>[id,assignment()])),
    xlrPatch:Object.fromEntries(ANALOG_OUT_IDS.map((id,i)=>[`port:xlr-out:${pad(i+1)}`,id])),
    digitalBlocks:Object.fromEntries(Object.entries(DIGITAL_FAMILIES).map(([family,count])=>[family,Object.fromEntries(blockKeys(count).map((n,i)=>[n,INPUT_BLOCKS[(family==='card-out'?4:family==='aes50-a-out'?8:14)+i]]))])),
    fxInputRoutes:Object.fromEntries(seq(4,i=>[`fx:${pad(i)}`,{L:`bus:${pad(i+12)}`,R:`bus:${pad(i+12)}`}])),
  };
}
export function resolveInputSignal(routing,id) {
  if(INPUT_SIGNALS.includes(id)){
    const index=Number(id.split(':')[1])-1, start=1+8*Math.floor(index/8);
    return offsetId(routing.inputBlocks[pad(start)],index%8);
  }
  if(AUX_SIGNALS.includes(id))return offsetId(routing.auxRemap,Number(id.split(':')[1])-1);
  return id;
}
export function resolveChannelSource(state,id) {
  const a=state.console.routing.inputSources[id];
  return a?{...a,sourceId:resolveInputSignal(state.console.routing,a.sourceId)}:null;
}
const pair = a=>a&&Object.getPrototypeOf(a)===Object.prototype&&Object.keys(a).length===2&&Object.hasOwn(a,'sourceId')&&Object.hasOwn(a,'component');
export function validChannelSource(targetId,a){
  const c=channels.get(targetId);
  if(!c||!pair(a)||typeof a.sourceId!=='string')return false;
  if(c.type==='fxReturn')return (a.sourceId==='off'&&a.component==='mono')||(/^fx:0[1-4]$/.test(a.sourceId)&&['L','R'].includes(a.component));
  return ['input','aux'].includes(c.type)&&a.component==='mono'&&
    (a.sourceId==='off'||INPUT_SIGNALS.includes(a.sourceId)||AUX_SIGNALS.includes(a.sourceId)||inputPorts.includes(a.sourceId)||channels.get(a.sourceId)?.type==='bus');
}
export function validAssignment(a,analog=true){
  if(!a||Object.getPrototypeOf(a)!==Object.prototype||Object.keys(a).length!==5||!['sourceId','component','tap','delayMs','delayEnabled'].every(k=>Object.hasOwn(a,k)))return false;
  const c=channels.get(a.sourceId);
  const componentOk=c?(c.signalChannels===2?['L','R'].includes(a.component):a.component==='mono'):
    a.sourceId==='monitor' ? ['L','R'].includes(a.component) : ['off','talkback'].includes(a.sourceId)&&a.component==='mono';
  return componentOk&&OUTPUT_TAPS.includes(a.tap)&&typeof a.delayEnabled==='boolean'&&Number.isFinite(a.delayMs)&&a.delayMs>=0&&a.delayMs<=500&&(analog||(!a.delayEnabled&&a.delayMs===0));
}
// A subgroup configuration is distinct from individual membership. Old snapshots
// with per-send SUB assignments also remain valid.
export const isSubgroupSend = send => send?.type==='send' &&
  (send.parameters['send.tap']==='subgroup'||send.parameters['send.subgroupAssigned']===true);
export const effectiveSendDb = send => isSubgroupSend(send)
  ? (send.parameters['send.subgroupAssigned'] ? 0 : '-inf') : send.parameters['send.levelDb'];
export const effectiveSendTap = send => isSubgroupSend(send) ? 'post-fader'
  : send.parameters['send.tap']??send.parameters['matrixSend.tap'];
export const configuredSendMode = send => isSubgroupSend(send) ? 'subgroup' : effectiveSendTap(send);
// An active send reserves an edge even if muted, so unmuting never creates a cycle.
export function findRoutingCycle(state){
  const edges=new Map();
  const link=(a,b)=>{if(!edges.has(a))edges.set(a,[]);edges.get(a).push(b);};
  for(const [id,a] of Object.entries(state.console.routing.inputSources))if(channels.get(a.sourceId)?.type==='bus')link(a.sourceId,id);
  for(const s of Object.values(state.console.sends))if(effectiveSendDb(s)!=='-inf')link(s.sourceId,s.destinationId);
  // A slot's active algorithm reserves each wet path even if its side is muted.
  // Turning an effect on is itself cycle-checked; OFF has no wet path.
  for(const id of FX_RETURN_IDS){
    const a=state.console.routing.inputSources[id],route=state.console.routing.fxInputRoutes[a.sourceId];
    if(route&&state.console.fx[a.sourceId]?.parameters?.['fx.algorithm']!=='off'&&route[a.component]!=='off')link(route[a.component],id);
  }
  const done=new Set(),active=new Set(),stack=[];
  function visit(id){
    if(active.has(id))return [...stack.slice(stack.indexOf(id)),id];
    if(done.has(id))return null;
    active.add(id);stack.push(id);
    for(const to of edges.get(id)??[]){const result=visit(to);if(result)return result;}
    stack.pop();active.delete(id);done.add(id);return null;
  }
  for(const id of edges.keys()){const result=visit(id);if(result)return result;}
  return null;
}
export function digitalSource(routing,family,index){
  const start=1+8*Math.floor((index-1)/8), offset=(index-1)%8;
  const block=routing.digitalBlocks[family][pad(start)];
  if(block==='aux-mon')return offset<6?`port:aux-out:${pad(offset+1)}`:`monitor:${offset===6?'L':'R'}`;
  return offsetId(block,offset);
}
export function applyRoute(state,kind,targetId,value){
  const r=state.console.routing;
  const reject=message=>({ok:false,error:{code:'INVALID_ROUTE',message}});
  if(typeof kind!=='string'||typeof targetId!=='string')return reject('Invalid route target');
  let routing={...r}, path;
  const update=(key,id,v)=>{routing[key]={...r[key],[id]:v};path=['console','routing',key,id];};
  if(kind==='input-block'&&Object.hasOwn(r.inputBlocks,targetId)&&INPUT_BLOCKS.includes(value))update('inputBlocks',targetId,value);
  else if(kind==='aux-remap'&&targetId==='aux'&&AUX_REMAP.includes(value)){routing.auxRemap=value;path=['console','routing','auxRemap'];}
  else if(kind==='channel-source'&&Object.hasOwn(r.inputSources,targetId)&&validChannelSource(targetId,value)&&channels.get(targetId)?.type!=='fxReturn')update('inputSources',targetId,{...value});
  else if(kind==='fx-input'&&Object.hasOwn(r.fxInputRoutes,targetId)&&validFxInputRoute(value))
    update('fxInputRoutes',targetId,{...value});
  else if(kind==='fx-output'&&Object.hasOwn(r.fxInputRoutes,targetId)&&validFxOutputRoute(value)){
    routing.inputSources={...r.inputSources};
    for(const id of FX_RETURN_IDS)if(r.inputSources[id].sourceId===targetId)routing.inputSources[id]={sourceId:'off',component:'mono'};
    for(const side of ['L','R'])if(value[side]!=='off')routing.inputSources[value[side]]={sourceId:targetId,component:side};
    path=['console','routing','inputSources'];
  }
  else if(['analog','aux','p16'].includes(kind)){
    const key={analog:'outputAssignments',aux:'auxAssignments',p16:'p16Assignments'}[kind];
    if(!Object.hasOwn(r[key],targetId)||!validAssignment(value,kind==='analog'))return reject('Invalid output assignment');
    update(key,targetId,{...value});
  }else if(kind==='xlr-block'&&['01','05','09','13'].includes(targetId)&&XLR_BLOCKS.includes(value)){
    routing.xlrPatch={...r.xlrPatch};
    for(let i=0;i<4;i++)routing.xlrPatch[`port:xlr-out:${pad(Number(targetId)+i)}`]=offsetId(value,i);
    path=['console','routing','xlrPatch'];
  }else if(kind==='digital-block'){
    const [family,start]=typeof targetId==='string'?targetId.split('/'):[];
    if(!Object.hasOwn(DIGITAL_FAMILIES,family)||!Object.hasOwn(r.digitalBlocks[family],start)||targetId!==family+'/'+start||!DIGITAL_BLOCKS.includes(value))return reject('Invalid digital block');
    routing.digitalBlocks={...r.digitalBlocks,[family]:{...r.digitalBlocks[family],[start]:value}};
    path=['console','routing','digitalBlocks',family,start];
  }else return reject('Unknown or invalid routing selection');
  const next={...state,console:{...state.console,routing}};
  const cycle=findRoutingCycle(next);
  if(cycle)return {ok:false,error:{code:'ROUTING_CYCLE',message:cycle.join(' → ')}};
  return {ok:true,next,changedPaths:JSON.stringify(r)===JSON.stringify(routing)?[]:[path]};
}
