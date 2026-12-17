import test from 'node:test';
import assert from 'node:assert/strict';
import { createInitialState, createConsoleStore, serializeState, deserializeState, validateState } from '../../src/core/state/index.js';
import { compileRoutingPlan } from '../../src/audio/engine/routingPlan.js';
import { createStage, bandCoefficients, responseDb, stageConfig, targetReduction, transferLevel } from '../../src/audio/dsp/channelDSP.js';
import { runProcessingOfflineChecks } from '../../src/audio/engine/processingOffline.js';
import { transferSegments } from '../../src/app/dynamicsGraph.js';
import { measureSamples } from '../../src/audio/dsp/levels.js';
const rate=48000,defaults=()=>createInitialState().console.channels['in:01'].parameters;
const signal=(amp=.125,f=1000,seconds=.6)=>Float32Array.from({length:Math.round(rate*seconds)},(_,i)=>amp*Math.sin(2*Math.PI*f*i/rate));
const level=(x,skip=.4)=>measureSamples(x.subarray(Math.round(skip*rate))).rmsDbfs;
function render(kind,p,input){const s=createStage(kind,rate,stageConfig(p,kind)),out=new Float32Array(input.length);s.process(input,out);return {out,gr:s.reductionDb};}
const close=(a,b,tol=.35)=>assert.ok(Math.abs(a-b)<tol,`${a} vs ${b}`);
test('CP-001 schema 3 migrates schema 2 to bypass defaults, preserves gain and rejects missing current fields',()=>{
  const s=createInitialState();s.schemaVersion=2;s.console.channels['in:01'].parameters['channel.trimDb']=5;
  for(const ch of Object.values(s.console.channels))for(const k of Object.keys(ch.parameters))if(/^(eq\.|gate\.|dynamics\.|channel\.hpf)/.test(k))delete ch.parameters[k];
  const migrated=deserializeState(JSON.stringify(s));assert.equal(migrated.schemaVersion,6);
  assert.equal(migrated.console.channels['in:01'].parameters['channel.trimDb'],5);
  assert.equal(migrated.console.channels['in:01'].parameters['eq.enabled'],false);
  delete migrated.console.channels['in:01'].parameters['eq.enabled'];assert.equal(validateState(migrated).ok,false);
});
test('CP-002 scoped registry parameters, selection, and independent bypass persistence',()=>{
  const s=createConsoleStore();const set=(targetId,parameterId,value)=>s.dispatch({type:'parameter.set',actor:'user',targetId,parameterId,value});
  assert.equal(set('in:01','eq.2.gainDb',12).ok,true);assert.equal(set('in:01','eq.enabled',true).ok,true);
  assert.equal(set('in:01','eq.enabled',false).ok,true);assert.equal(s.getState().console.channels['in:01'].parameters['eq.2.gainDb'],12);
  assert.equal(s.getState().console.channels['in:02'].parameters['eq.2.gainDb'],0);
  assert.equal(set('in:01','eq.5.gainDb',2).ok,false);assert.equal(set('bus:01','eq.6.gainDb',2).ok,true);
  assert.equal(set('bus:01','gate.enabled',true).ok,false);assert.equal(set('in:01','channel.hpfHz',0).ok,false);
  assert.deepEqual(deserializeState(serializeState(s.getState())),s.getState());
});
test('CP-003 shared HA is the source node, signed trim is a separate channel stage, taps are distinct',()=>{
  const s=createInitialState(),p=s.console.channels['in:01'].parameters;p['channel.trimDb']=-6;p['channel.polarityInverted']=true;
  s.console.headAmps['port:local-in:01'].parameters['headAmp.gainDb']=12;
  s.console.routing.inputSources['in:02']={sourceId:'port:local-in:01',component:'mono'};
  for(const id of ['in:01','in:02'])s.console.channels[id].parameters['channel.mainAssign']=true;
  const plan=compileRoutingPlan(s),e=plan.effects;
  close(e['port:local-in:01'].config.value,10**.6,1e-8);
  close(e['in:01/mono/trim'].config.value,-(10**(-.3)),1e-8);assert.equal(e['in:02/mono/trim'].config.value,1);
  assert.ok(plan.edges.some(e=>e.from==='in:01/mono/post-eq'&&e.to==='in:01/mono/dynamics'));
  p['dynamics.position']='pre-eq';const next=compileRoutingPlan(s);
  assert.ok(next.edges.some(e=>e.from==='in:01/mono/dynamics'&&e.to==='in:01/mono/pre-eq'));
});
test('CP-004 filter coefficient and response model matches actual stage PCM for peak and cut',()=>{
  const p=defaults();p['eq.enabled']=true;p['eq.2.frequencyHz']=1000;p['eq.2.gainDb']=12;
  const x=signal();close(level(render('eq',p,x).out)-level(x),12,.05);
  const c=bandCoefficients('peak',1000,12,1,rate);close(responseDb(c,1000,rate),12,.01);
  p['channel.hpfEnabled']=true;p['channel.hpfHz']=200;const bass=signal(.125,50);
  close(level(render('hpf',p,bass).out)-level(bass),responseDb(bandCoefficients('low-cut',200,0,1,rate),50,rate),.05);
  p['eq.enabled']=false;assert.deepEqual(render('eq',p,x).out,x);
});
test('CP-005 self Gate/Ducker, expander, threshold and hold',()=>{
  const p=defaults(),x=signal();p['gate.enabled']=true;p['gate.thresholdDb']=-10;p['gate.rangeDb']=30;p['gate.releaseMs']=10;
  const closed=render('gate',p,x);close(level(closed.out)-level(x),-30);close(closed.gr,30);
  p['gate.mode']='ducker';close(level(render('gate',p,x).out)-level(x),0);
  p['gate.mode']='exp3';close(targetReduction('gate',stageConfig(p,'gate'),-20),20);
  p['gate.mode']='gate';p['gate.thresholdDb']=-35;p['gate.holdMs']=100;const stage=createStage('gate',rate,stageConfig(p,'gate'));
  stage.process(x,new Float32Array(x.length));assert.ok(stage.reductionDb<.1);
  stage.process(new Float32Array(rate*.06),new Float32Array(rate*.06));assert.ok(stage.reductionDb<.1);
  stage.process(new Float32Array(rate*.3),new Float32Array(rate*.3));assert.ok(stage.reductionDb>29);
});
test('CP-006 compressor ratio, mix, knee, detector and bypass',()=>{
  const p=defaults(),x=signal();p['dynamics.enabled']=true;p['dynamics.thresholdDb']=-30;p['dynamics.attackMs']=1;
  const y=render('dynamics',p,x);close(level(y.out)-level(x),-(20*Math.log10(.125)+30)*.75,.3);
  close(targetReduction('dynamics',{thresholdDb:-24,ratio:4,kneeDb:0,mode:'compressor'},-12),9);
  p['dynamics.mix']=0;assert.deepEqual(render('dynamics',p,x).out,x);
  p['dynamics.mix']=100;p['dynamics.detector']='rms';assert.ok(render('dynamics',p,x).gr<y.gr);
  p['dynamics.enabled']=false;assert.deepEqual(render('dynamics',p,x).out,x);
});
test('CP-007 coefficient update and bypass transitions remain finite',()=>{
  const p=defaults(),x=signal();p['eq.enabled']=true;const stage=createStage('eq',rate,stageConfig(p,'eq'));
  stage.process(x,new Float32Array(x.length));p['eq.2.frequencyHz']=50;p['eq.2.gainDb']=15;p['eq.2.q']=10;
  stage.configure(stageConfig(p,'eq'));const out=new Float32Array(x.length);stage.process(x,out);assert.ok(out.every(Number.isFinite));
  p['eq.enabled']=false;stage.configure(stageConfig(p,'eq'));stage.process(x,out);close(level(out),level(x),.01);
});
test('CP-008 no fabricated offline tests without real browser context',async()=>assert.deepEqual(await runProcessingOfflineChecks(null),{available:false,results:[]}));

test('CP-009 transfer plots follow hard gate switching, makeup/mix and the actual DSP gain',()=>{
  const p=defaults();p['gate.thresholdDb']=-40;p['gate.rangeDb']=30;
  const gate=stageConfig(p,'gate'),branches=transferSegments('gate',gate);
  assert.equal(branches.length,2);
  close(branches[0].at(-1)[1],-70,1e-5);close(branches[1][0][1],-40,1e-5);
  gate.mode='ducker';close(transferLevel('gate',gate,-50),-50);close(transferLevel('gate',gate,-30),-60);
  p['dynamics.enabled']=true;p['dynamics.thresholdDb']=-30;p['dynamics.mix']=50;p['dynamics.makeupDb']=6;
  p['dynamics.attackMs']=1;
  const config=stageConfig(p,'dynamics'),stage=createStage('dynamics',rate,config);
  const x=new Float32Array(rate).fill(.25),y=new Float32Array(rate);stage.process(x,y);
  close(stage.detectorDb,20*Math.log10(.25),.001);
  close(stage.appliedGainDb,20*Math.log10(y.at(-1)/.25),.001);
  close(transferLevel('dynamics',config,stage.detectorDb),stage.detectorDb+stage.appliedGainDb,.001);
});
