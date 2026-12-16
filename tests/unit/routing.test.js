import test from 'node:test';
import assert from 'node:assert/strict';
import { createInitialState,createConsoleStore,validateState,serializeState,deserializeState } from '../../src/core/state/index.js';
import { INPUT_BLOCKS,DIGITAL_BLOCKS,AUX_REMAP,assignment,resolveChannelSource,digitalSource,findRoutingCycle } from '../../src/core/routing/model.js';
import { createRoutingPreview } from '../../src/core/routing/preview.js';
import { compileRoutingPlan } from '../../src/audio/engine/routingPlan.js';
import { createRoutingGraph } from '../../src/audio/engine/routingGraph.js';
import { runRoutingOfflineChecks } from '../../src/audio/engine/routingOffline.js';
import { getControlBinding } from '../../src/core/selectors/bindings.js';
import { TAP_IDS } from '../../src/audio/engine/testPath.js';
const cmd=(s,routeKind,targetId,value)=>s.dispatch({type:'routing.commit',actor:'user',routeKind,targetId,value,expectedRevision:s.getState().revision});
const source=(s,id,src)=>cmd(s,'channel-source',id,{sourceId:src,component:'mono'});
const param=(s,targetId,parameterId,value)=>s.dispatch({type:'parameter.set',actor:'user',targetId,parameterId,value});
const plan=(s,listenTarget='main:LR',testPort='port:local-in:01')=>compileRoutingPlan(s.getState(),{listenTarget,testPort});
const edge=(p,from,to)=>p.edges.find(e=>e.from===from&&e.to===to);
const n=i=>String(i).padStart(2,'0');

test('RT-001: 20 input blocks, 25 digital blocks, five aux remaps, 32 independent logical inputs',()=>{
  assert.equal(new Set(INPUT_BLOCKS).size,20);assert.equal(new Set(DIGITAL_BLOCKS).size,25);assert.equal(AUX_REMAP.length,5);
  const s=createInitialState();
  for(let i=1;i<=32;i++)assert.equal(resolveChannelSource(s,'in:'+n(i)).sourceId,'port:local-in:'+n(i));
});
test('RT-002: preview never changes state; confirmation patches eight sequential sources',()=>{
  const s=createConsoleStore(),draft=createRoutingPreview(s),old=s.getState();
  assert.equal(draft.preview('input-block','01','port:aes50-a-in:17').ok,true);assert.equal(s.getState(),old);
  assert.equal(draft.confirm().ok,true);
  for(let i=1;i<=8;i++)assert.equal(resolveChannelSource(s.getState(),'in:'+n(i)).sourceId,'port:aes50-a-in:'+n(i+16));
  assert.equal(resolveChannelSource(s.getState(),'in:09').sourceId,'port:local-in:09');
  assert.equal(getControlBinding(s.getState(),'selected:ha-gain'),null);
});
test('RT-003: individual direct source follows neither input-block nor other channel',()=>{
  const s=createConsoleStore();source(s,'in:01','port:local-in:32');
  cmd(s,'input-block','01','port:card-in:09');
  assert.equal(resolveChannelSource(s.getState(),'in:01').sourceId,'port:local-in:32');
  assert.equal(resolveChannelSource(s.getState(),'in:02').sourceId,'port:card-in:10');
  assert.equal(getControlBinding(s.getState(),'selected:ha-gain').targetId,'port:local-in:32');
});
test('RT-004: cancel, stale revision, invalid route and preview value detachment',()=>{
  const s=createConsoleStore(),d=createRoutingPreview(s);
  d.preview('input-block','01','port:card-in:01');d.cancel();assert.equal(d.confirm().error.code,'NO_PREVIEW');
  const a={sourceId:'port:local-in:03',component:'mono'};
  d.preview('channel-source','in:01',a);a.sourceId='port:local-in:08';
  assert.equal(d.confirm().ok,true);assert.equal(resolveChannelSource(s.getState(),'in:01').sourceId,'port:local-in:03');
  d.preview('input-block','01','port:card-in:01');param(s,'in:01','channel.faderDb',0);
  assert.equal(d.confirm().error.code,'STALE_REVISION');
  assert.equal(d.preview('input-block','01','port:local-in:02').ok,false);
  assert.equal(d.confirm().ok,false);assert.equal(s.getState().console.routing.inputBlocks['01'],'port:local-in:01');
});
test('RT-005: aux remap sequential and preserves Aux 5–8',()=>{
  const s=createConsoleStore();assert.equal(cmd(s,'aux-remap','aux','port:card-in:01').ok,true);
  for(let i=1;i<=4;i++)assert.equal(resolveChannelSource(s.getState(),'aux:'+n(i)).sourceId,'port:card-in:'+n(i));
  assert.equal(resolveChannelSource(s.getState(),'aux:05').sourceId,'port:aux-in:05');
  assert.equal(resolveChannelSource(s.getState(),'aux:07').sourceId,'port:usb-playback:01');
});
test('RT-006: analog, Aux, P16 independent; XLR patch changes exactly four without changing mix',()=>{
  const s=createConsoleStore();const original=s.getState().console.channels;
  assert.equal(cmd(s,'analog','out:01',assignment('in:32','mono','pre-fader',15,true)).ok,true);
  assert.equal(cmd(s,'aux','port:aux-out:01',assignment('bus:02')).ok,true);
  assert.equal(cmd(s,'p16','port:p16-out:01',assignment('main:LR','R')).ok,true);
  assert.equal(cmd(s,'xlr-block','01','out:09').ok,true);
  const r=s.getState().console.routing;
  for(let i=1;i<=4;i++)assert.equal(r.xlrPatch['port:xlr-out:'+n(i)],'out:'+n(i+8));
  assert.equal(r.xlrPatch['port:xlr-out:05'],'out:05');
  assert.equal(r.outputAssignments['out:01'].sourceId,'in:32');
  assert.equal(r.auxAssignments['port:aux-out:01'].sourceId,'bus:02');assert.equal(r.p16Assignments['port:p16-out:01'].component,'R');
  assert.equal(s.getState().console.channels,original);
  assert.equal(validateState(s.getState()).ok,true);
});
test('RT-007: card and AES outputs accept all 25 block choices independently',()=>{
  const s=createConsoleStore();
  for(const block of DIGITAL_BLOCKS)assert.equal(cmd(s,'digital-block','card-out/01',block).ok,true);
  assert.equal(cmd(s,'digital-block','aes50-a-out/41','out:09').ok,true);
  assert.equal(cmd(s,'digital-block','aes50-b-out/41','port:p16-out:09').ok,true);
  const r=s.getState().console.routing;
  assert.equal(digitalSource(r,'aes50-a-out',48),'out:16');
  assert.equal(digitalSource(r,'aes50-b-out',48),'port:p16-out:16');
  assert.equal(digitalSource(r,'card-out',7),'monitor:L');
  assert.equal(digitalSource(r,'card-out',8),'monitor:R');
  assert.equal(cmd(s,'digital-block','card-out/41','out:01').ok,false);
});
test('RT-008: reject invalid output component/delay or immutable FX source, preserve state',()=>{
  const s=createConsoleStore(),before=s.getState();
  for(const a of [assignment('main:LR'),assignment('in:01','L'),assignment('bus:01','mono','invalid'),assignment('bus:01','mono','post-fader',501,true),{sourceId:'bus:01'}])assert.equal(cmd(s,'analog','out:01',a).ok,false);
  assert.equal(cmd(s,'p16','port:p16-out:01',assignment('bus:01','mono','post-fader',1,true)).ok,false);
  assert.equal(source(s,'fxret:01:L','port:local-in:01').ok,false);assert.equal(s.getState(),before);
});
test('RT-009: direct and multi-bus feedback rejected on both patch and send changes',()=>{
  const s=createConsoleStore();
  assert.equal(source(s,'in:01','bus:01').ok,true);
  const a=param(s,'send:in:01>bus:01','send.levelDb',0);assert.equal(a.error.code,'ROUTING_CYCLE');
  assert.equal(param(s,'send:in:01>bus:02','send.levelDb',0).ok,true);
  assert.equal(param(s,'send:in:02>bus:01','send.levelDb',0).ok,true);
  assert.equal(source(s,'in:02','bus:02').error.code,'ROUTING_CYCLE');
  assert.equal(findRoutingCycle(s.getState()),null);
  const invalid=structuredClone(s.getState());invalid.console.routing.inputSources['in:02']={sourceId:'bus:02',component:'mono'};
  assert.equal(validateState(invalid).ok,false);assert.throws(()=>serializeState(invalid));
});
test('RT-010: finite muted send still reserves its topology; disconnect level frees route',()=>{
  const s=createConsoleStore();param(s,'send:in:01>bus:01','send.muted',true);param(s,'send:in:01>bus:01','send.levelDb',-6);
  assert.equal(source(s,'in:01','bus:01').error.code,'ROUTING_CYCLE');
  param(s,'send:in:01>bus:01','send.levelDb','-inf');assert.equal(source(s,'in:01','bus:01').ok,true);
});
test('RT-011: legacy schema-1 snapshot migration preserves explicit routes and levels',()=>{
  const s=createInitialState();const r=s.console.routing;
  const prior={inputSources:Object.fromEntries(Object.keys(r.inputSources).map(id=>[id,resolveChannelSource(s,id)])),outputAssignments:Object.fromEntries(Object.entries(r.outputAssignments).map(([id,a])=>[id,{sourceId:a.sourceId,component:a.component}])),xlrPatch:r.xlrPatch,fxInputRoutes:r.fxInputRoutes};
  prior.inputSources['in:02']={sourceId:'port:card-in:05',component:'mono'};
  s.schemaVersion=1;s.console.routing=prior;s.console.channels['in:02'].parameters['channel.faderDb']=-4;
  const restored=deserializeState(JSON.stringify(s));
  assert.equal(restored.schemaVersion,3);assert.equal(restored.console.routing.inputSources['in:01'].sourceId,'signal:01');
  assert.equal(resolveChannelSource(restored,'in:02').sourceId,'port:card-in:05');
  assert.equal(restored.console.channels['in:02'].parameters['channel.faderDb'],-4);
  prior.outputAssignments['out:01'].foo=1;assert.throws(()=>deserializeState(JSON.stringify(s)));
});
test('RT-012: compiler pre/post send and XLR path use independent actual graph nodes',()=>{
  const s=createConsoleStore();param(s,'send:in:01>bus:01','send.levelDb',0);param(s,'bus:01','channel.faderDb',0);
  const p=plan(s,'port:xlr-out:01');
  assert.equal(edge(p,'in:01/mono/pre','bus:01/raw').gain,1);
  assert.equal(edge(p,'in:01/mono/pre','in:01/mono/post').gain,0);
  assert.equal(edge(p,'bus:01/mono/post','out:01').gain,1);
  assert.equal(edge(p,'out:01','port:xlr-out:01').gain,1);
  param(s,'send:in:01>bus:01','send.tap','post-fader');
  assert.equal(edge(plan(s,'port:xlr-out:01'),'in:01/mono/post','bus:01/raw').gain,1);
});
test('RT-013: pure direct digital bypass and programmable delay, no processing channel necessary',()=>{
  const s=createConsoleStore();cmd(s,'digital-block','card-out/01','port:aes50-b-in:41');
  const p=plan(s,'port:card-out:01','port:aes50-b-in:41');
  assert.equal(edge(p,'port:aes50-b-in:41','port:card-out:01').gain,1);
  cmd(s,'analog','out:01',assignment('in:01','mono','input',30,true));
  assert.equal(plan(s,'port:xlr-out:01').nodes.find(n=>n.id==='out:01').delay,.03);
  cmd(s,'analog','out:01',assignment('in:01','mono','input',30,false));
  assert.equal(plan(s,'port:xlr-out:01').nodes.find(n=>n.id==='out:01').delay,0);
  assert.equal(s.getState().console.routing.outputAssignments['out:01'].delayMs,30);
});
test('RT-014: main stereo pan, independent monitor target and selected meter',()=>{
  const s=createConsoleStore();param(s,'in:32','channel.mainAssign',true);param(s,'in:32','channel.pan',-1);
  s.dispatch({type:'channel.select',actor:'user',targetId:'in:32'});
  const p=plan(s);
  assert.deepEqual(p.output,['main:LR/L/post','main:LR/R/post']);
  assert.equal(edge(p,'in:32/mono/post','main:LR/L/raw').gain,1);
  assert.equal(edge(p,'in:32/mono/post','main:LR/R/raw').gain,0);
  assert.equal(p.meters[TAP_IDS.input],'in:32/mono/pre-eq');
});
test('RT-015: invalid imported block selections rejected; round trip preserves v2 routes',()=>{
  const s=createConsoleStore();cmd(s,'digital-block','aes50-b-out/41','out:09');cmd(s,'analog','out:01',assignment('in:01','mono','input',40,true));
  assert.deepEqual(deserializeState(serializeState(s.getState())),s.getState());
  for(const modify of [r=>r.inputBlocks['01']='port:local-in:02',r=>r.digitalBlocks['card-out']['01']='out:05',r=>r.auxRemap='port:local-in:05']){
    const b=structuredClone(s.getState());modify(b.console.routing);assert.equal(validateState(b).ok,false);
  }
});
class Param{constructor(){this.value=0;}cancelScheduledValues(){}cancelAndHoldAtTime(){}setValueAtTime(v){this.value=v;}linearRampToValueAtTime(v){this.value=v;}}
class Node{constructor(kind){this.kind=kind;this.connections=[];this.stops=0;this.starts=0;}connect(n,...args){this.connections.push([n,...args]);}disconnect(){this.connections=[];}start(){this.starts++;}stop(){this.stops++;}}
class Context{
  constructor(){this.currentTime=0;this.sampleRate=48000;this.nodes=[];this.destination=new Node('destination');}
  make(k){const n=new Node(k);this.nodes.push(n);return n;}
  createGain(){const n=this.make('gain');n.gain=new Param();return n;}
  createOscillator(){const n=this.make('oscillator');n.frequency=new Param();return n;}
  createAnalyser(){const n=this.make('analyser');n.getFloatTimeDomainData=b=>b.fill(.01);return n;}
  createDelay(){const n=this.make('delay');n.delayTime=new Param();return n;}
  createWaveShaper(){return this.make('limit');}
  createChannelMerger(){return this.make('merger');}
}
test('RT-016: actual Web Audio node contract, delay and stereo merger, graph cleanup on topology change',()=>{
  const s=createConsoleStore(),c=new Context(),g=createRoutingGraph(c);
  cmd(s,'analog','out:01',assignment('in:01','mono','input',50,true));
  g.apply(plan(s,'port:xlr-out:01'),1,{immediate:true});g.start();
  assert.equal(c.nodes.filter(n=>n.kind==='delay').length,1);
  const original=[...c.nodes],osc=original.find(n=>n.kind==='oscillator');
  assert.equal(osc.starts,1);assert.equal(c.nodes.filter(n=>n.kind==='limit').length,2);
  assert.equal(g.isReady(),false);c.currentTime=.2;assert.equal(g.isReady(),true);assert.ok(g.measure()[TAP_IDS.output]);
  g.apply(plan(s,'port:xlr-out:01'),.2);assert.deepEqual(c.nodes,original);
  cmd(s,'analog','out:01',assignment('in:01','mono','input',50,false));
  g.apply(plan(s,'port:xlr-out:01'),1);assert.equal(osc.stops,1);assert.ok(original.every(n=>n.connections.length===0));
  const next=c.nodes.slice(original.length);assert.equal(next.find(n=>n.kind==='oscillator').starts,1);
  g.dispose();assert.ok(next.every(n=>n.connections.length===0));assert.equal(g.isReady(),false);
});
test('RT-017: actual OfflineAudioContext test reports unavailable in Node, not a pass',async()=>{
  assert.deepEqual(await runRoutingOfflineChecks(null),{available:false,results:[]});
});
