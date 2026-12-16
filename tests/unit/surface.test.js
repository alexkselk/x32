import test from 'node:test';
import assert from 'node:assert/strict';
import {positionToDb,dbToPosition,FADER_MAX} from '../../src/app/faderScale.js';
import {surfaceBaseBinding,surfaceChannelIds,surfaceMeterId} from '../../src/core/selectors/surface.js';
import {getControlBinding} from '../../src/core/selectors/bindings.js';
import {createInitialState,createConsoleStore} from '../../src/core/state/index.js';
import {compileRoutingPlan} from '../../src/audio/engine/routingPlan.js';

test('FS-001: continuous monotone project fader scale, distinct digital silence and unity',()=>{
  assert.equal(positionToDb(0),'-inf');assert.equal(positionToDb(1),-90);assert.equal(positionToDb(FADER_MAX),10);
  assert.equal(dbToPosition('-inf'),0);assert.equal(dbToPosition(0),790);
  assert.equal(positionToDb(dbToPosition(0)),0);
  let previous=-Infinity;
  for(let i=1;i<=FADER_MAX;i++){const value=positionToDb(i);assert.ok(value>=previous);previous=value;}
  for(const db of [-90,-70,-60,-40,-30,-20,-10,-5,0,10])assert.ok(Math.abs(positionToDb(dbToPosition(db))-db)<.21);
  assert.throws(()=>dbToPosition(20));assert.throws(()=>positionToDb(NaN));
});
test('FS-002: base strip identity stays distinct from a SOF binding',()=>{
  const s=createInitialState();s.session.selectedChannelId='bus:01';s.session.sof.active=true;
  const b=surfaceBaseBinding(s,'left:01'),send=getControlBinding(s,'left:01');
  assert.equal(b.targetId,'in:01');assert.equal(send.targetId,'send:in:01>bus:01');
  assert.equal(send.parameterId,'send.levelDb');assert.equal(surfaceBaseBinding(s,'main').targetId,'main:LR');
});
test('FS-003: actual real-surface meter plan includes post-fader channels and two main components, no DCA meters',()=>{
  const state=createInitialState(),options={testPort:'port:local-in:01',listenTarget:'main:LR',sourceMode:'sine',surfaceMeters:true};
  const p=compileRoutingPlan(state,options);
  assert.equal(surfaceChannelIds(state).length,16);
  assert.equal(Object.keys(p.meters).filter(k=>k.startsWith('surface:')).length,18);
  assert.equal(p.meters[surfaceMeterId('in:16')],'in:16/mono/post');
  assert.equal(p.meters[surfaceMeterId('main:LR','L')],'main:LR/L/post');
  assert.equal(p.meters[surfaceMeterId('main:LR','R')],'main:LR/R/post');
  assert.ok(!Object.keys(p.meters).some(k=>k.includes('dca:')));
  state.session.banks.right='buses-1-8';state.session.selectedChannelId='in:01';state.session.sof.active=true;
  const next=compileRoutingPlan(state,options);
  assert.equal(next.meters[surfaceMeterId('bus:08')],'bus:08/mono/post');
  assert.equal(Object.keys(next.meters).filter(k=>k.startsWith('surface:')).length,26);
});
test('FS-004: stale revision rejects fader dispatch after bank switch; main stays on Main LR',()=>{
  const store=createConsoleStore(),b=getControlBinding(store.getState(),'left:01');
  store.dispatch({type:'bank.select',actor:'user',side:'left',layer:'inputs-17-32'});
  const r=store.dispatch({type:'control.set',actor:'user',controlId:b.controlId,targetId:b.targetId,parameterId:b.parameterId,value:0,expectedRevision:b.revision});
  assert.equal(r.error.code,'STALE_REVISION');assert.equal(store.getState().console.channels['in:01'].parameters['channel.faderDb'],'-inf');
  assert.equal(store.getState().console.channels['in:17'].parameters['channel.faderDb'],'-inf');
  const main=getControlBinding(store.getState(),'main');
  assert.equal(store.dispatch({type:'control.set',actor:'user',controlId:main.controlId,targetId:main.targetId,parameterId:main.parameterId,value:-3,expectedRevision:main.revision}).ok,true);
  assert.equal(store.getState().console.channels['main:LR'].parameters['channel.faderDb'],-3);
});
