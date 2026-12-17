import test from 'node:test';
import assert from 'node:assert/strict';
import { createInitialState,createConsoleStore,serializeState,deserializeState } from '../../src/core/state/index.js';
import { compileRoutingPlan } from '../../src/audio/engine/routingPlan.js';
import { createFxStage,fxConfig } from '../../src/audio/dsp/fxDSP.js';

const cmd=(store,type,fields)=>store.dispatch({type,actor:'user',...fields});
const set=(store,targetId,parameterId,value)=>cmd(store,'parameter.set',{targetId,parameterId,value});
const plan=s=>compileRoutingPlan(s,{testPort:'port:local-in:01',listenTarget:'main:LR',surfaceMeters:true});
const edge=(g,from,to)=>g.edges.find(e=>e.from===from&&e.to===to);

test('FX-001: wet-only bus routing, independent sources, real return path; Matrix cannot feed FX',()=>{
  const s=createInitialState(),c=s.console;
  const off=plan(s);
  assert.equal(edge(off,'fx:01/L/in','fx:01/L/wet'),undefined);
  assert.equal(s.console.fx['fx:05'].parameters,undefined);
  const store=createConsoleStore({initialState:s});
  assert.equal(set(store,'fx:05','fx.algorithm','hall').ok,false);
  assert.equal(cmd(store,'routing.commit',{routeKind:'fx-input',targetId:'fx:01',value:{L:'matrix:01',R:'bus:14'},expectedRevision:0}).ok,false);
  assert.ok(cmd(store,'routing.commit',{routeKind:'fx-input',targetId:'fx:01',value:{L:'bus:13',R:'bus:14'},expectedRevision:0}).ok);
  assert.ok(set(store,'fx:01','fx.algorithm','stereo-delay').ok);
  assert.ok(set(store,'fxret:01:L','channel.faderDb',-8).ok);
  const example=store.getState();
  assert.equal(example.console.channels['in:01'].parameters['channel.faderDb'],c.channels['in:01'].parameters['channel.faderDb']);
  const g=plan(example);
  assert.ok(edge(g,'bus:13/mono/post','fx:01/L/in'));
  assert.ok(edge(g,'bus:14/mono/post','fx:01/R/in'));
  assert.ok(edge(g,'fx:01/L/in','fx:01/L/wet'));
  assert.equal(g.effects['fx:01/R/wet'].kind,'fx');
  assert.ok(edge(g,'fx:01/L/wet','fxret:01:L/raw'));
  assert.ok(edge(g,'fxret:01:L/mono/post','main:LR/L/raw'));
  assert.equal(g.meters['fx-out:fx:01:L'],'fx:01/L/wet');
  assert.equal(example.console.channels['fxret:01:L'].parameters['channel.faderDb'],-8);
  assert.deepEqual(deserializeState(serializeState(example)),example);
});
test('FX-005: fresh stereo returns are assigned to Main LR without the example preset; explicit off survives import',()=>{
  const s=createInitialState(),c=s.console;
  for(let i=1;i<=4;i++)for(const side of ['L','R']){
    const p=c.channels['fxret:0'+i+':'+side].parameters;
    assert.equal(p['channel.mainAssign'],true);
    assert.equal(p['channel.pan'],side==='L'?-1:1);
    assert.equal(p['channel.faderDb'],'-inf');
  }
  // Manual wet-only mix: dry channel is deliberately not assigned to Main.
  c.fx['fx:01'].parameters['fx.algorithm']='stereo-delay';
  c.channels['in:01'].parameters['channel.faderDb']=0;
  c.sends['send:in:01>bus:13'].parameters['send.levelDb']=0;
  c.channels['bus:13'].parameters['channel.faderDb']=0;
  c.channels['fxret:01:L'].parameters['channel.faderDb']=-6;
  c.channels['fxret:01:R'].parameters['channel.faderDb']=-12;
  c.channels['main:LR'].parameters['channel.faderDb']=0;
  const g=plan(s);
  assert.equal(edge(g,'in:01/mono/post','main:LR/L/raw'),undefined);
  assert.equal(edge(g,'fxret:01:L/mono/post','main:LR/L/raw').gain,1);
  assert.equal(edge(g,'fxret:01:R/mono/post','main:LR/R/raw').gain,1);
  assert.equal(edge(g,'fxret:01:L/mono/post','main:LR/R/raw').gain,0);
  assert.ok(edge(g,'fxret:01:R/mono/post','main:LR/L/raw').gain<1e-10);
  const store=createConsoleStore({initialState:s});
  assert.ok(set(store,'fxret:01:L','channel.mainAssign',false).ok);
  const old=deserializeState(serializeState(store.getState()));
  assert.equal(old.console.channels['fxret:01:L'].parameters['channel.mainAssign'],false);
  assert.equal(old.console.channels['fxret:01:L'].parameters['channel.faderDb'],-6);
  assert.equal(edge(plan(old),'fxret:01:L/mono/post','main:LR/L/raw'),undefined);
  assert.equal(edge(plan(old),'fxret:01:R/mono/post','main:LR/R/raw').gain,1);
});
test('FX-002: reject feedback on enabling, routing, or raising a return send; muted edges still reserved',()=>{
  const store=createConsoleStore();
  assert.ok(set(store,'send:fxret:01:L>bus:13','send.levelDb',-12).ok); // OFF has no wet path
  assert.equal(set(store,'fx:01','fx.algorithm','hall').error.code,'ROUTING_CYCLE');
  assert.ok(set(store,'send:fxret:01:L>bus:13','send.levelDb','-inf').ok);
  assert.ok(set(store,'fx:01','fx.algorithm','hall').ok);
  assert.ok(set(store,'fx:01','fx.muteL',true).ok);
  assert.equal(set(store,'send:fxret:01:L>bus:13','send.levelDb',0).error.code,'ROUTING_CYCLE');
  assert.ok(set(store,'send:fxret:01:L>bus:14','send.levelDb',0).ok);
  assert.equal(cmd(store,'routing.commit',{routeKind:'fx-input',targetId:'fx:01',value:{L:'bus:14',R:'bus:13'},expectedRevision:store.getState().revision}).error.code,'ROUTING_CYCLE');
});
function impulse(config,rate,seconds){
  const dsp=createFxStage(rate,config),out=new Float32Array(Math.round(rate*seconds));
  for(let start=0;start<out.length;start+=128){
    const block=new Float32Array(Math.min(128,out.length-start));if(start===0)block[0]=1;
    dsp.process(block,out.subarray(start,start+block.length));
  }
  return out;
}
test('FX-003: actual DSP impulse: delayed echo, decaying decorrelated reverb and off silence',()=>{
  const rate=48000,p=createInitialState().console.fx['fx:01'].parameters;
  p['fx.algorithm']='stereo-delay';p['fx.timeL']=100;p['fx.feedbackL']=50;
  const out=impulse(fxConfig(p,'L'),rate,.4);
  assert.equal(out[0],0);assert.equal(out[4799],0);assert.equal(out[4800],1);assert.ok(out[9600]>0&&out[9600]<.5);
  p['fx.algorithm']='hall';p['fx.decaySec']=.9;
  const L=impulse(fxConfig(p,'L'),rate,2),R=impulse(fxConfig(p,'R'),rate,2);
  const energy=(a,start,end)=>a.subarray(rate*start,rate*end).reduce((sum,v)=>sum+v*v,0);
  assert.equal(L[0],0);assert.ok(energy(L,0,.5)>.001);assert.ok(energy(L,1,2)<energy(L,0,.5)*.02);
  assert.ok(L.some((v,i)=>Math.abs(v-R[i])>.005));
  p['fx.algorithm']='off';assert.ok(impulse(fxConfig(p,'L'),rate,.25).every(v=>v===0));
});
test('FX-004: v4 migration preserves routing and initializes effects off',()=>{
  const old=createInitialState();old.schemaVersion=4;
  for(const [id,r] of Object.entries(old.console.routing.fxInputRoutes)){
    old.console.routing.fxInputRoutes[id]=r.L;delete old.console.fx[id].parameters;
  }
  old.console.channels['in:01'].parameters['channel.faderDb']=-11;
  const next=deserializeState(JSON.stringify(old));
  assert.equal(next.schemaVersion,6);
  assert.deepEqual(next.console.routing.fxInputRoutes['fx:03'],{L:'bus:15',R:'bus:15'});
  assert.equal(next.console.fx['fx:03'].parameters['fx.algorithm'],'off');
  assert.equal(next.console.channels['in:01'].parameters['channel.faderDb'],-11);
});

test('FX-006: explicit outputs repatch wet edges without changing levels and reject loops/duplicate sides',()=>{
  const store=createConsoleStore(),route=(value)=>cmd(store,'routing.commit',{routeKind:'fx-output',targetId:'fx:01',value,expectedRevision:store.getState().revision});
  set(store,'fx:01','fx.algorithm','hall');set(store,'fxret:02:L','channel.faderDb',-7);
  const old=store.getState();
  assert.ok(route({L:'fxret:02:L',R:'off'}).ok);
  const s=store.getState(),g=plan(s);
  assert.deepEqual(s.console.routing.inputSources['fxret:01:L'],{sourceId:'off',component:'mono'});
  assert.deepEqual(s.console.channels,old.console.channels);
  assert.ok(edge(g,'fx:01/L/wet','fxret:02:L/raw'));
  assert.equal(edge(g,'fx:01/L/wet','fxret:01:L/raw'),undefined);
  assert.deepEqual(deserializeState(serializeState(s)),s);
  assert.equal(route({L:'fxret:02:L',R:'fxret:02:L'}).error.code,'INVALID_ROUTE');
  assert.ok(set(store,'send:fxret:01:L>bus:13','send.levelDb',0).ok);
  assert.equal(route({L:'fxret:01:L',R:'off'}).error.code,'ROUTING_CYCLE');
});
