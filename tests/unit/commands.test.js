import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createConsoleStore, createInitialState, validateState, serializeState,
} from '../../src/core/state/index.js';
import {
  getControlBinding, getBankBindings, selectParameter, deriveSofMode, selectEffectiveMute,
} from '../../src/core/selectors/index.js';
import { reduceCommand } from '../../src/core/commands/index.js';

const cmd = (type, fields = {}, actor = 'user') => ({ type, actor, ...fields });
const set = (targetId, parameterId, value, fields = {}) => cmd('parameter.set', { targetId, parameterId, value, ...fields });
const control = (store, controlId, value) => {
  const b = getControlBinding(store.getState(), controlId);
  assert.ok(b, controlId);
  return cmd('control.set', { controlId, targetId: b.targetId, parameterId: b.parameterId, value, expectedRevision: b.revision });
};
const select = (store, targetId) => store.dispatch(cmd('channel.select', {targetId}));
const bank = (store, side, layer) => store.dispatch(cmd('bank.select', {side,layer}));
const sof = (store, active) => store.dispatch(cmd('sof.set',{active}));
const value = (store, targetId, parameterId) => selectParameter(store.getState(),targetId,parameterId).value;

test('CE-001: frozen detached initial state; prior snapshots never change',()=>{
  const initial=createInitialState(), store=createConsoleStore({initialState:initial});
  initial.console.channels['in:01'].parameters['channel.faderDb']=-1;
  const before=store.getState(), identity=before.console.channels['in:02'];
  assert.equal(before.console.channels['in:01'].parameters['channel.faderDb'],'-inf');
  assert.throws(()=>{before.console.channels['in:01'].parameters['channel.faderDb']=0},TypeError);
  const event=store.dispatch(set('in:01','channel.faderDb',-4));
  assert.equal(event.status,'accepted');
  assert.equal(store.getState().revision,1);
  assert.equal(before.console.channels['in:01'].parameters['channel.faderDb'],'-inf');
  assert.equal(store.getState().console.channels['in:02'],identity);
  assert.equal(validateState(store.getState()).ok,true);
});
test('CE-002: same parameter through strip and selected screen uses one state',()=>{
  const store=createConsoleStore();
  assert.equal(store.dispatch(control(store,'left:01',-8)).ok,true);
  assert.equal(getControlBinding(store.getState(),'selected:level').value,-8);
  assert.equal(store.dispatch(control(store,'selected:level',-12)).ok,true);
  assert.equal(getControlBinding(store.getState(),'left:01').value,-12);
});
test('CE-003: invalid values/targets and unavailable parameters are atomic rejects',()=>{
  const store=createConsoleStore(), before=store.getState();
  for(const [command,code] of [
    [set('in:01','channel.faderDb',NaN),'INVALID_VALUE'],
    [set('in:01','channel.faderDb',11),'INVALID_VALUE'],
    [set('port:card-in:01','headAmp.gainDb',3),'UNKNOWN_TARGET'],
    [set('bus:01','channel.trimDb',3),'UNAVAILABLE_PARAMETER'],
    [set('__proto__','channel.faderDb',0),'UNKNOWN_TARGET'],
    [set('in:01','__proto__',0),'UNAVAILABLE_PARAMETER'],
  ]){
    const r=store.dispatch(command);
    assert.equal(r.error.code,code);
    assert.equal(store.getState(),before);
  }
  assert.equal(store.getEvents().length,6);
});
test('CE-004: accepted/rejected/noop revisions and event continuity',()=>{
  const store=createConsoleStore({now:()=>12345});
  store.dispatch(set('in:01','channel.muted',true));
  store.dispatch(set('in:01','channel.muted',true));
  store.dispatch(set('in:01','channel.muted',17));
  const events=store.getEvents();
  assert.deepEqual(events.map(x=>[x.status,x.previousRevision,x.revision,x.timestamp]),[
    ['accepted',0,1,12345],['noop',1,1,12345],['rejected',1,1,12345]]);
  assert.deepEqual(events.map(x=>x.eventId),['event:1','event:2','event:3']);
  assert.deepEqual(events[0].changedPaths,[['console','channels','in:01','parameters','channel.muted']]);
  assert.throws(()=>events[0].changedPaths.push(['bad']),TypeError);
  assert.equal(events[2].errorCode,'INVALID_VALUE');
});
test('CE-005: SELECT is singular, DCA is not selectable, no audio-parameter change',()=>{
  const store=createConsoleStore(), consoleBefore=store.getState().console;
  assert.equal(select(store,'in:17').ok,true);
  assert.equal(select(store,'matrix:03').ok,true);
  assert.equal(select(store,'dca:01').error.code,'INVALID_SELECTION');
  assert.equal(store.getState().session.selectedChannelId,'matrix:03');
  assert.equal(store.getState().console,consoleBefore);
});
test('CE-006: banks independent, direct bindings include all layer entities',()=>{
  const store=createConsoleStore();
  assert.equal(getBankBindings(store.getState(),'left').length,16);
  assert.equal(getBankBindings(store.getState(),'right').length,8);
  assert.equal(getControlBinding(store.getState(),'right:01').targetId,'dca:01');
  store.dispatch(control(store,'left:01',-4));
  bank(store,'left','inputs-17-32');
  assert.equal(getControlBinding(store.getState(),'left:01').targetId,'in:17');
  assert.equal(getControlBinding(store.getState(),'left:01').value,'-inf');
  assert.equal(getControlBinding(store.getState(),'right:01').targetId,'dca:01');
  bank(store,'left','aux-usb-fx');
  assert.equal(getControlBinding(store.getState(),'left:08').targetId,'aux:08');
  assert.equal(getControlBinding(store.getState(),'left:16').targetId,'fxret:04:R');
  bank(store,'left','bus-masters');
  assert.equal(getControlBinding(store.getState(),'left:16').targetId,'bus:16');
  bank(store,'right','matrix-main-c');
  assert.equal(getControlBinding(store.getState(),'right:07').targetId,'main:C');
  assert.equal(getControlBinding(store.getState(),'right:08'),null);
  bank(store,'left','inputs-1-16');
  assert.equal(getControlBinding(store.getState(),'left:01').value,-4);
  assert.equal(getControlBinding(store.getState(),'main').targetId,'main:LR');
});
test('CE-007: sending a stale gesture after bank switch cannot change either channel',()=>{
  const store=createConsoleStore(), stale=control(store,'left:01',-2);
  bank(store,'left','inputs-17-32');
  const before=store.getState();
  assert.equal(store.dispatch(stale).error.code,'STALE_REVISION');
  assert.equal(store.getState(),before);
  assert.equal(value(store,'in:01','channel.faderDb'),'-inf');
  assert.equal(value(store,'in:17','channel.faderDb'),'-inf');
  assert.equal(store.dispatch({...stale,expectedRevision:before.revision}).error.code,'STALE_BINDING');
});
test('CE-008: SOF two directions reference exactly the same send',()=>{
  const store=createConsoleStore();
  select(store,'bus:03'); assert.equal(sof(store,true).ok,true);
  assert.equal(deriveSofMode(store.getState()),'inputs-to-bus');
  const left=getControlBinding(store.getState(),'left:01');
  assert.equal(left.targetId,'send:in:01>bus:03');
  store.dispatch(control(store,'left:01',-12));
  assert.equal(value(store,'in:01','channel.faderDb'),'-inf');
  sof(store,false); select(store,'in:01'); bank(store,'right','buses-1-8'); sof(store,true);
  assert.equal(deriveSofMode(store.getState()),'source-to-buses');
  const right=getControlBinding(store.getState(),'right:03');
  assert.equal(right.targetId,left.targetId);
  assert.equal(right.value,-12);
  store.dispatch(control(store,'right:03',-6));
  assert.equal(value(store,'bus:03','channel.faderDb'),'-inf');
  assert.equal(value(store,left.targetId,'send.levelDb'),-6);
  assert.equal(value(store,'send:in:02>bus:03','send.levelDb'),'-inf');
  sof(store,false);
  assert.equal(getControlBinding(store.getState(),'right:03').targetId,'bus:03');
});
test('CE-009: compatible switches retain SOF; invalid context deactivates it',()=>{
  const store=createConsoleStore();
  assert.equal(sof(store,true).error.code,'SOF_UNAVAILABLE');
  select(store,'bus:03'); sof(store,true);
  bank(store,'left','inputs-17-32');
  assert.equal(store.getState().session.sof.active,true);
  assert.equal(getControlBinding(store.getState(),'left:01').targetId,'send:in:17>bus:03');
  bank(store,'left','bus-masters');
  assert.equal(store.getState().session.sof.active,false);
  select(store,'in:01'); bank(store,'right','buses-1-8'); sof(store,true);
  bank(store,'right','buses-9-16');
  assert.equal(getControlBinding(store.getState(),'right:01').targetId,'send:in:01>bus:09');
  assert.equal(store.getState().session.sof.active,true);
  select(store,'matrix:01'); assert.equal(store.getState().session.sof.active,true); // left bank still bus masters
  bank(store,'left','inputs-1-16'); assert.equal(store.getState().session.sof.active,false);
});
test('CE-010: selected HA follows physical source, trim stays with logical channel',()=>{
  const initial=createInitialState();
  initial.console.routing.inputSources['in:02']={sourceId:'port:local-in:01',component:'mono'};
  const store=createConsoleStore({initialState:initial});
  store.dispatch(control(store,'selected:ha-gain',18));
  store.dispatch(control(store,'selected:trim',-3));
  select(store,'in:02');
  assert.equal(getControlBinding(store.getState(),'selected:ha-gain').value,18);
  assert.equal(getControlBinding(store.getState(),'selected:trim').value,0);
  select(store,'bus:01');
  assert.equal(getControlBinding(store.getState(),'selected:ha-gain'),null);
  assert.equal(getControlBinding(store.getState(),'selected:trim'),null);
});
test('CE-011: restore is atomic and revision is local, independent of imported sequence',()=>{
  const store=createConsoleStore();
  store.dispatch(set('in:01','channel.faderDb',-5));
  const initial=createInitialState();
  initial.revision=999; initial.console.channels['in:01'].parameters['channel.faderDb']=-9;
  initial.session.selectedChannelId='in:03';
  const json=serializeState(initial);
  const result=store.dispatch(cmd('project.restore',{json,expectedRevision:1}));
  assert.equal(result.ok,true); assert.equal(result.revision,2);
  assert.equal(value(store,'in:01','channel.faderDb'),-9);
  assert.equal(store.getState().session.selectedChannelId,'in:03');
  assert.deepEqual(store.getEvents().at(-1).changedPaths,[['console'],['session']]);
  assert.equal(store.getEvents().at(-1).command.json,undefined);
  assert.equal(store.dispatch(cmd('project.restore',{json})).status,'noop');
  assert.equal(store.getState().revision,2);
});
test('CE-012: rejected import and stale restore do not change state',()=>{
  const store=createConsoleStore();
  const before=store.getState();
  const corrupt=createInitialState(); corrupt.console.channels['in:01'].id='in:02';
  const incompatible=createInitialState(); incompatible.session.sof.active=true;
  for(const json of ['{',JSON.stringify(corrupt),JSON.stringify(incompatible)]){
    assert.equal(store.dispatch(cmd('project.restore',{json})).error.code,'INVALID_SNAPSHOT');
    assert.equal(store.getState(),before);
  }
  assert.equal(store.dispatch(cmd('project.restore',{json:serializeState(before),expectedRevision:1})).error.code,'STALE_REVISION');
  assert.equal(store.getState(),before);
});
test('CE-013: subscriber observes committed state, unsubscribe and observer errors isolated',()=>{
  const captured=[],errors=[];
  const store=createConsoleStore({onSubscriberError:e=>errors.push(e.message)});
  const stop=store.subscribe((state,event)=>captured.push([state.revision,event.status]));
  store.subscribe(()=>{throw new Error('test listener')});
  assert.equal(store.dispatch(set('in:01','channel.faderDb',-3)).ok,true);
  store.dispatch(set('in:01','channel.faderDb',-3));
  stop(); store.dispatch(set('in:01','channel.faderDb',-2));
  assert.deepEqual(captured,[[1,'accepted'],[1,'noop']]);
  assert.equal(errors.length,3);
  assert.equal(store.getState().revision,2);
});
test('CE-014: nested dispatch during subscription rejected without re-notifying',()=>{
  const store=createConsoleStore();
  let called=0;
  store.subscribe(()=>{called++;assert.equal(store.dispatch(set('in:02','channel.faderDb',0)).error.code,'REENTRANT_DISPATCH')});
  store.dispatch(set('in:01','channel.faderDb',-3));
  assert.equal(called,1);
  assert.equal(value(store,'in:02','channel.faderDb'),'-inf');
  assert.deepEqual(store.getEvents().map(x=>x.status),['accepted','rejected']);
});
test('CE-015: event history bounded and actor preserved, unknown fields rejected',()=>{
  const store=createConsoleStore({maxEvents:2});
  const first=store.dispatch(cmd('parameter.set',{targetId:'in:01',parameterId:'channel.faderDb',value:-1},'training'));
  assert.equal(store.getEvents()[0].actor,'training');
  store.dispatch(set('in:01','channel.faderDb',-2,{surprise:'not logged'}));
  store.dispatch(set('in:01','channel.faderDb',-2));
  const history=store.getEvents();
  assert.equal(first.eventId,'event:1');
  assert.deepEqual(history.map(e=>e.eventId),['event:2','event:3']);
  assert.equal(history[0].command.surprise,undefined);
  assert.equal(history[0].errorCode,'UNKNOWN_FIELD');
});
test('CE-016: pure reducer structural sharing, original unchanged',()=>{
  const state=createInitialState();
  const next=reduceCommand(state,set('in:01','channel.faderDb',-12));
  assert.equal(next.ok,true);
  assert.equal(next.next.console.channels['in:01'].parameters['channel.faderDb'],-12);
  assert.equal(state.console.channels['in:01'].parameters['channel.faderDb'],'-inf');
  assert.equal(next.next.console.routing,state.console.routing);
  assert.equal(next.next.revision,0);
});
test('CE-017: no revision overflow, reject unknown actor/command/bank/missing revision',()=>{
  const initial=createInitialState();initial.revision=Number.MAX_SAFE_INTEGER;
  const store=createConsoleStore({initialState:initial});
  assert.equal(store.dispatch(set('in:01','channel.faderDb',0)).error.code,'REVISION_EXHAUSTED');
  assert.equal(store.dispatch(cmd('arbitrary')).error.code,'UNKNOWN_COMMAND');
  assert.equal(store.dispatch(cmd('channel.select',{targetId:'in:01'},'unknown')).error.code,'INVALID_ACTOR');
  assert.equal(bank(store,'left','dca').error.code,'INVALID_BANK');
  assert.equal(store.dispatch(cmd('control.set',{controlId:'left:01',targetId:'in:01',parameterId:'channel.faderDb',value:0})).error.code,'MISSING_FIELD');
  assert.equal(store.getState().revision,Number.MAX_SAFE_INTEGER);
});
test('CE-018: mute reasons derived independently without overwriting local mute',()=>{
  const initial=createInitialState();
  initial.console.muteGroups['mute:01'].memberIds=['in:01'];
  initial.console.dcaGroups['dca:01'].memberIds=['in:01'];
  const store=createConsoleStore({initialState:initial});
  store.dispatch(set('in:01','channel.muted',true));
  store.dispatch(set('mute:01','muteGroup.active',true));
  store.dispatch(set('dca:01','dca.muted',true));
  assert.deepEqual(selectEffectiveMute(store.getState(),'in:01').reasons,['local','mute:01','dca:01']);
  store.dispatch(set('mute:01','muteGroup.active',false));
  assert.equal(selectEffectiveMute(store.getState(),'in:01').muted,true);
  store.dispatch(set('in:01','channel.muted',false));
  assert.deepEqual(selectEffectiveMute(store.getState(),'in:01').reasons,['dca:01']);
});
test('CE-019: 100 consecutive bank changes retain inventory and state integrity',()=>{
  const store=createConsoleStore(), base=store.getState().console;
  for(let i=0;i<100;i++) assert.equal(bank(store,'left',i%2===0?'inputs-17-32':'inputs-1-16').status,'accepted');
  assert.equal(store.getState().revision,100);
  assert.equal(store.getState().console,base);
  assert.equal(validateState(store.getState()).ok,true);
});
