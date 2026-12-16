import test from 'node:test';
import assert from 'node:assert/strict';
import { createInitialState,createConsoleStore,deserializeState,serializeState } from '../../src/core/state/index.js';
import { compileRoutingPlan } from '../../src/audio/engine/routingPlan.js';
import { getControlBinding,deriveSofMode } from '../../src/core/selectors/bindings.js';
import { sendContext } from '../../src/app/sendsPanel.js';

const p=(s,id)=>s.console.channels[id].parameters;
const send=(s,src,dst)=>s.console.sends[`send:${src}>${dst}`].parameters;
const plan=(s,target,surfaceMeters=false)=>compileRoutingPlan(s,{testPort:'port:local-in:01',listenTarget:target,surfaceMeters});
const edge=(g,from,to)=>g.edges.find(e=>e.from===from&&e.to===to);
const cmd=(store,type,fields)=>store.dispatch({type,actor:'user',...fields});
test('BUS-001: matrix restricted sources, pre/post tap, independent mono and stereo fold-down',()=>{
  const s=createInitialState();assert.equal(Object.keys(s.console.sends).length,876);
  assert.equal(s.console.sends['send:in:01>matrix:01'],undefined);
  p(s,'in:01')['channel.faderDb']=0;p(s,'in:01')['channel.monoAssign']=true;p(s,'main:C')['channel.faderDb']=0;
  send(s,'in:01','bus:01')['send.levelDb']=0;
  send(s,'bus:01','matrix:01')['send.levelDb']=0;
  send(s,'bus:01','matrix:01')['matrixSend.tap']='pre-fader';
  send(s,'main:LR','matrix:01')['send.levelDb']=0;
  send(s,'main:C','matrix:01')['send.levelDb']=0;
  const g=plan(s,'matrix:01');
  assert.equal(edge(g,'bus:01/mono/pre','matrix:01/raw').gain,1);
  assert.equal(edge(g,'main:LR/L/post','matrix:01/raw').gain,.5);
  assert.equal(edge(g,'main:LR/R/post','matrix:01/raw').gain,.5);
  assert.equal(edge(g,'in:01/mono/post','main:C/raw').gain,1);
  assert.equal(edge(g,'main:C/mono/post','matrix:01/raw').gain,1);
  assert.deepEqual(g.output,['matrix:01/mono/post','matrix:01/mono/post']);
  send(s,'bus:01','matrix:01')['matrixSend.tap']='post-fader';assert.equal(edge(plan(s,'matrix:01'),'bus:01/mono/post','matrix:01/raw').gain,1);
  assert.equal(createConsoleStore({initialState:s}).dispatch({type:'parameter.set',actor:'user',targetId:'send:bus:01>matrix:01',parameterId:'matrixSend.tap',value:'pre-eq'}).ok,false);
});
test('BUS-002: matrix SOF in both directions resolves same send; Main LR fader never reassigned',()=>{
  const store=createConsoleStore();
  cmd(store,'channel.select',{targetId:'bus:01'});cmd(store,'bank.select',{side:'right',layer:'matrix-main-c'});
  assert.equal(deriveSofMode(store.getState()),'source-to-matrices');cmd(store,'sof.set',{active:true});
  const b=getControlBinding(store.getState(),'right:01');assert.equal(b.targetId,'send:bus:01>matrix:01');
  assert.ok(cmd(store,'control.set',{controlId:b.controlId,targetId:b.targetId,parameterId:b.parameterId,value:-6,expectedRevision:b.revision}).ok);
  cmd(store,'channel.select',{targetId:'matrix:01'});cmd(store,'bank.select',{side:'left',layer:'bus-masters'});
  cmd(store,'sof.set',{active:true});
  assert.equal(deriveSofMode(store.getState()),'buses-to-matrix');
  assert.equal(getControlBinding(store.getState(),'left:01').value,-6);
  assert.equal(getControlBinding(store.getState(),'main').targetId,'main:LR');
  assert.equal(sendContext(store.getState()).items.length,18);
});
test('BUS-003: subgroup effective unity post-fader, normal level retained; cycle rejected',()=>{
  const s=createInitialState(),sp=send(s,'in:01','bus:01');sp['send.levelDb']=-12;sp['send.subgroupAssigned']=true;
  assert.equal(edge(plan(s,'bus:01'),'in:01/mono/post','bus:01/raw').gain,1);
  sp['send.subgroupAssigned']=false;assert.ok(Math.abs(edge(plan(s,'bus:01'),'in:01/mono/pre','bus:01/raw').gain-10**(-12/20))<1e-8);
  sp['send.levelDb']='-inf';s.console.routing.inputSources['in:01']={sourceId:'bus:01',component:'mono'};
  const store=createConsoleStore({initialState:s});
  assert.equal(cmd(store,'parameter.set',{targetId:'send:in:01>bus:01',parameterId:'send.subgroupAssigned',value:true}).error.code,'ROUTING_CYCLE');
});
test('BUS-004: prior v3 snapshot migrates without changing mix; metered inactive send has no destination edge',()=>{
  const old=createInitialState();old.schemaVersion=3;
  for(const [id,s] of Object.entries(old.console.sends)){if(s.type==='matrixSend')delete old.console.sends[id];else delete s.parameters['send.subgroupAssigned'];}
  for(const c of Object.values(old.console.channels))for(const k of ['channel.monoAssign','channel.monoLevelDb','channel.matrixPolarityInverted'])delete c.parameters[k];
  send(old,'in:01','bus:01')['send.levelDb']=-8;
  const s=deserializeState(JSON.stringify(old));assert.equal(s.schemaVersion,4);assert.equal(send(s,'in:01','bus:01')['send.levelDb'],-8);
  assert.equal(send(s,'bus:01','matrix:01')['send.levelDb'],'-inf');assert.deepEqual(deserializeState(serializeState(s)),s);
  const g=plan(s,'bus:01',true);
  assert.equal(g.meters['send:in:01>bus:01'],'meter:send:in:01>bus:01');
  assert.equal(edge(g,'meter:send:in:01>bus:02','bus:02/raw'),undefined);
});
