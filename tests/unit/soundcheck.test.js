import test from 'node:test';
import assert from 'node:assert/strict';
import { DEMO_TRACKS, DEMO_BPM, DEMO_BEATS, generateDemoStems,generateNoise,sourcePortsFor,SOURCE_MODES } from '../../src/audio/sources/virtualSources.js';
import {createDemoState} from '../../src/audio/sources/demoPreset.js';
import {compileRoutingPlan} from '../../src/audio/engine/routingPlan.js';
import {createRoutingGraph} from '../../src/audio/engine/routingGraph.js';
import {runSoundcheckOfflineChecks} from '../../src/audio/engine/soundcheckOffline.js';
import {validateState,createConsoleStore} from '../../src/core/state/index.js';
import {measureSamples} from '../../src/audio/dsp/levels.js';

test('VS-001: 16 unique channels and matching distinct virtual local ports; source modes independent',()=>{
  assert.equal(DEMO_TRACKS.length,16);
  assert.equal(new Set(DEMO_TRACKS.map(t=>t.port)).size,16);
  assert.equal(new Set(DEMO_TRACKS.map(t=>t.channelId)).size,16);
  assert.deepEqual(SOURCE_MODES,['sine','white','pink','demo']);
  assert.deepEqual(sourcePortsFor('white','port:card-in:07'),['port:card-in:07']);
  assert.deepEqual(sourcePortsFor('demo','port:card-in:07'),DEMO_TRACKS.map(t=>t.port));
});
test('VS-002: original loop has synchronized, distinct finite nonzero stems, bounded peaks and faded joins',()=>{
  const rate=22050,a=generateDemoStems(rate),b=generateDemoStems(rate);
  assert.equal(a.length,16);
  const length=Math.round(rate*60/DEMO_BPM*DEMO_BEATS);
  for(let i=0;i<a.length;i++){
    const m=measureSamples(a[i]);assert.equal(a[i].length,length);assert.ok(m&&m.rms>.002&&m.peak<=.5);
    assert.equal(a[i][0],0);assert.ok(Math.abs(a[i].at(-1))<1e-6);
    assert.deepEqual(a[i],b[i]);
    if(i>0)assert.notDeepEqual(a[i],a[i-1]);
  }
});
test('VS-003: white/pink deterministic, finite noise with distinct temporal structure',()=>{
  const white=generateNoise('white',44100,.5),pink=generateNoise('pink',44100,.5);
  assert.notDeepEqual(white,pink);assert.deepEqual(white,generateNoise('white',44100,.5));
  const roughness=a=>a.slice(1).reduce((sum,x,i)=>sum+(x-a[i])**2,0)/a.reduce((sum,x)=>sum+x*x,0);
  assert.ok(roughness(pink)<roughness(white)*.8);
  for(const a of [white,pink]){const m=measureSamples(a);assert.ok(m.rms>.01&&m.peak<=.251);}
});
test('VS-004: demo preset is a valid independent console scene; all 16 sources reach stereo master',()=>{
  const s=createDemoState(),p=compileRoutingPlan(s,{testPort:'port:local-in:01',listenTarget:'main:LR',sourceMode:'demo'});
  assert.equal(validateState(s).ok,true);assert.equal(p.sourcePorts.length,16);
  assert.equal(p.edges.filter(e=>e.from.startsWith('in:')&&e.to==='main:LR/L/raw').length,16);
  assert.equal(p.edges.filter(e=>e.from.startsWith('in:')&&e.to==='main:LR/R/raw').length,16);
  for(const t of DEMO_TRACKS)assert.ok(p.edges.some(e=>e.from===t.port&&e.to===t.channelId+'/raw'));
  for(const ch of Object.values(s.console.channels).filter(c=>c.type==='fxReturn')){
    assert.equal(p.edges.find(e=>e.from===ch.id+'/mono/pre'&&e.to===ch.id+'/mono/post').gain,0);
  }
  const st=createConsoleStore({initialState:s});
  const r=st.dispatch({type:'parameter.set',actor:'user',targetId:'in:09',parameterId:'channel.muted',value:true});assert.equal(r.ok,true);
  const changed=compileRoutingPlan(st.getState(),{testPort:'port:local-in:01',listenTarget:'main:LR',sourceMode:'demo'});
  assert.equal(changed.edges.find(e=>e.from==='in:09/mono/pre'&&e.to==='in:09/mono/post').gain,0);
  assert.ok(changed.edges.find(e=>e.from==='in:08/mono/pre'&&e.to==='in:08/mono/post').gain>0);
});
class Param{constructor(){this.value=0;}cancelScheduledValues(){}cancelAndHoldAtTime(){}setValueAtTime(v){this.value=v;}linearRampToValueAtTime(v){this.value=v;}}
class Node{constructor(kind){this.kind=kind;this.starts=[];this.stops=0;}connect(){}disconnect(){}start(...args){this.starts.push(args);}stop(){this.stops++;}}
class Context{
  constructor(){this.currentTime=0;this.sampleRate=8000;this.nodes=[];this.destination=new Node('destination');this.buffers=0;}
  make(kind){const n=new Node(kind);this.nodes.push(n);return n;}
  createGain(){const n=this.make('gain');n.gain=new Param();return n;}
  createOscillator(){const n=this.make('oscillator');n.frequency=new Param();return n;}
  createAnalyser(){const n=this.make('analyser');n.getFloatTimeDomainData=b=>b.fill(.01);return n;}
  createWaveShaper(){return this.make('limit');}
  createChannelMerger(){return this.make('merger');}
  createBuffer(ch,length,rate){this.buffers++;return {duration:length/rate,copyToChannel(){}};}
  createBufferSource(){return this.make('buffer');}
}
test('VS-005: synchronized actual source node contract; rebuild preserves loop position and buffer cache',()=>{
  const s=createDemoState(),ctx=new Context(),graph=createRoutingGraph(ctx);
  const plan=()=>compileRoutingPlan(s,{testPort:'port:local-in:01',listenTarget:'main:LR',sourceMode:'demo'});
  graph.apply(plan(),.7,{immediate:true});graph.start();
  const a=ctx.nodes.filter(n=>n.kind==='buffer');assert.equal(a.length,16);assert.equal(ctx.buffers,16);
  assert.ok(a.every(n=>n.loop&&n.starts.length===1&&n.starts[0][0]===0&&n.starts[0][1]===0));
  ctx.currentTime=1.5;s.session.selectedChannelId='in:09';graph.apply(plan(),.7);
  const b=ctx.nodes.filter(n=>n.kind==='buffer').slice(16);
  assert.equal(b.length,16);assert.equal(ctx.buffers,16);assert.ok(a.every(n=>n.stops===1));
  assert.ok(b.every(n=>n.starts[0][0]===1.5&&Math.abs(n.starts[0][1]-1.5)<1e-9));
  graph.dispose();assert.ok(b.every(n=>n.stops===1));
});
test('VS-006: unsupported source mode throws; offline checks report unavailable (no fake DSP result)',async()=>{
  assert.throws(()=>compileRoutingPlan(createDemoState(),{testPort:'port:local-in:01',listenTarget:'main:LR',sourceMode:'unknown'}));
  assert.deepEqual(await runSoundcheckOfflineChecks(null),{available:false,results:[]});
});
