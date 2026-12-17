import test from 'node:test';
import assert from 'node:assert/strict';
import {createInitialState,createConsoleStore} from '../../src/core/state/index.js';
import {compileRoutingPlan,DEFAULT_ROUTING_OPTIONS} from '../../src/audio/engine/routingPlan.js';
import {createSoloMonitor} from '../../src/app/soloMonitor.js';

test('SOLO: only selected post-fader taps feed the monitor, with stable graph and intact mix',()=>{
  const state=createInitialState(),options={...DEFAULT_ROUTING_OPTIONS,monitorSolo:true};
  const p=id=>state.console.channels[id].parameters;
  for(const id of ['in:01','in:02','in:03']){p(id)['channel.faderDb']=0;p(id)['channel.mainAssign']=true;}
  p('in:01')['channel.pan']=-1;p('in:02')['channel.pan']=1;p('in:02')['channel.muted']=true;
  const normal=compileRoutingPlan(state,options),solo=compileRoutingPlan(state,{...options,soloIds:['in:01','in:02']});
  assert.deepEqual(normal.nodes,solo.nodes);
  assert.deepEqual(normal.edges.map(({from,to})=>[from,to]),solo.edges.map(({from,to})=>[from,to]));
  assert.deepEqual(normal.output,solo.output);
  assert.deepEqual(normal.effects,solo.effects);
  assert.deepEqual(normal.edges.filter(e=>!e.to.startsWith('listen:solo:')),solo.edges.filter(e=>!e.to.startsWith('listen:solo:')));
  const gain=(plan,from,to)=>plan.edges.find(e=>e.from===from&&e.to===to).gain;
  assert.equal(gain(normal,'listen:normal:L','listen:solo:L'),1);
  assert.equal(gain(solo,'listen:normal:L','listen:solo:L'),0);
  assert.equal(gain(solo,'in:01/mono/post','listen:solo:L'),1);
  assert.equal(gain(solo,'in:01/mono/post','listen:solo:R'),0);
  assert.equal(gain(solo,'in:02/mono/post','listen:solo:R'),1);
  assert.equal(gain(solo,'in:02/mono/pre','in:02/mono/post'),0);
  assert.equal(gain(solo,'in:03/mono/post','listen:solo:L'),0);
  for(const id of ['in:01','in:02']){p(id)['channel.stereoLinked']=true;p(id)['channel.pan']=0;}
  const pair=compileRoutingPlan(state,{...options,soloIds:['in:01']});
  assert.equal(gain(pair,'in:01/mono/post','listen:solo:L'),1);
  assert.equal(gain(pair,'in:01/mono/post','listen:solo:R'),0);
  assert.equal(gain(pair,'in:02/mono/post','listen:solo:L'),0);
  assert.equal(gain(pair,'in:02/mono/post','listen:solo:R'),1);
});
test('SOLO local selection: additive, linked pair toggle, clear, no console mutations',()=>{
  const state=createInitialState(),store=createConsoleStore(state),before=store.getState(),solo=createSoloMonitor(store);
  solo.toggle('in:01');solo.toggle('in:03');solo.toggle('dca:01');
  assert.deepEqual(solo.getIds(),['in:01','in:03']);
  solo.toggle('in:01');assert.deepEqual(solo.getIds(),['in:03']);
  solo.clear();assert.deepEqual(solo.getIds(),[]);
  assert.strictEqual(store.getState(),before);
});
