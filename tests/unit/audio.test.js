import test from 'node:test';
import assert from 'node:assert/strict';
import { createConsoleStore, createInitialState, serializeState } from '../../src/core/state/index.js';
import { dbToGain, amplitudeToDbfs, measureSamples } from '../../src/audio/dsp/levels.js';
import { compileTestPath, TEST_SIGNAL, TAP_IDS, MAX_LISTEN_GAIN, OUTPUT_PEAK_CEILING, DEFAULT_LISTEN_LEVEL } from '../../src/audio/engine/testPath.js';
import { createTestGraph, METER_WINDOW, SMOOTH_SECONDS } from '../../src/audio/engine/testGraph.js';
import { createAudioEngine } from '../../src/audio/engine/audioEngine.js';
import { runOfflineChecks } from '../../src/audio/engine/offlineCheck.js';

// Contract stub: these tests exercise node connections, scheduling, lifecycle
// and actual meter buffer consumption. It is not a Web Audio DSP implementation.
class FakeParam {
  constructor(value=1){this.value=value;this.calls=[];}
  cancelAndHoldAtTime(t){this.calls.push(['hold',t]);}
  cancelScheduledValues(t){this.calls.push(['cancel',t]);}
  setValueAtTime(v,t){this.value=v;this.calls.push(['set',v,t]);}
  linearRampToValueAtTime(v,t){this.value=v;this.calls.push(['ramp',v,t]);}
}
class FakeNode {
  constructor(kind,ctx){this.kind=kind;this.ctx=ctx;this.connections=[];this.disconnects=0;}
  connect(node){this.connections.push(node);return node;}
  disconnect(){this.connections=[];this.disconnects++;}
}
class FakeContext {
  constructor({resumeError=null, resumeDeferred=null, sampleRate=48000, badAnalyser=false, creationError=false}={}){
    this.state='suspended';this.currentTime=0;this.sampleRate=sampleRate;this.nodes=[];
    this.resumeError=resumeError;this.resumeDeferred=resumeDeferred;this.badAnalyser=badAnalyser;this.creationError=creationError;
    this.resumeCalls=0;this.closeCalls=0;this.destination=new FakeNode('destination',this);
  }
  node(kind){const n=new FakeNode(kind,this);this.nodes.push(n);return n;}
  createGain(){const n=this.node('gain');n.gain=new FakeParam();return n;}
  createOscillator(){const n=this.node('oscillator');n.frequency=new FakeParam(440);n.starts=0;n.stops=0;n.start=()=>{n.starts++;};n.stop=()=>{n.stops++;};return n;}
  createAnalyser(){
    if(this.creationError)throw new Error('analyser creation failed');
    const n=this.node('analyser');n.pcm=0.25;
    n.getFloatTimeDomainData=array=>{array.fill(this.badAnalyser?NaN:n.pcm);};
    return n;
  }
  createWaveShaper(){return this.node('ceiling');}
  resume(){this.resumeCalls++;if(this.resumeError)return Promise.reject(this.resumeError);
    if(this.resumeDeferred)return this.resumeDeferred.promise.then(()=>{if(this.state!=='closed')this.state='running';});
    this.state='running';return Promise.resolve();
  }
  close(){this.closeCalls++;this.state='closed';return Promise.resolve();}
  gains(){return this.nodes.filter(n=>n.kind==='gain');}
  analysers(){return this.nodes.filter(n=>n.kind==='analyser');}
  oscillator(){return this.nodes.find(n=>n.kind==='oscillator');}
}
function deferred(){let resolve,reject;const promise=new Promise((yes,no)=>{resolve=yes;reject=no;});return {promise,resolve,reject};}
function nominalState(){
  const s=createInitialState();
  s.console.channels['in:01'].parameters['channel.faderDb']=0;
  s.console.channels['in:01'].parameters['channel.mainAssign']=true;
  s.console.channels['main:LR'].parameters['channel.faderDb']=0;
  return s;
}
function set(store,targetId,parameterId,value){return store.dispatch({type:'parameter.set',actor:'user',targetId,parameterId,value});}
function fixture(opts={}){
  const store=createConsoleStore({initialState:opts.state??nominalState()});
  const contexts=[];
  const engine=createAudioEngine({store,createContext:()=>{const c=new FakeContext(opts.context);contexts.push(c);return c;}});
  return {store,engine,contexts};
}
const close = (engine)=>engine.dispose();

test('AE-001: dB amplitude mapping and invalid values',()=>{
  assert.equal(dbToGain(0),1);
  assert.equal(dbToGain('-inf'),0);
  assert.equal(dbToGain(-Infinity),0);
  assert.ok(Math.abs(dbToGain(-6)-0.5011872336)<1e-10);
  assert.throws(()=>dbToGain(NaN),TypeError);
  assert.throws(()=>dbToGain('0'),TypeError);
  assert.equal(amplitudeToDbfs(0),-Infinity);
  assert.equal(amplitudeToDbfs(1),0);
});
test('AE-002: analytic sine and PCM measurements, silence distinguished from invalid samples',()=>{
  const length=4800, samples=Float32Array.from({length},(_,i)=>TEST_SIGNAL.peak*Math.sin(2*Math.PI*1000*i/48000));
  const m=measureSamples(samples);
  assert.ok(Math.abs(m.peak-0.125)<1e-8);
  assert.ok(Math.abs(m.rms-0.125/Math.sqrt(2))<1e-8);
  assert.ok(Math.abs(m.peakDbfs - (-18.06179974))<1e-6);
  assert.ok(Math.abs(m.rmsDbfs - (-21.07209970))<1e-6);
  assert.equal(measureSamples(new Float32Array(10)).peakDbfs,-Infinity);
  assert.equal(measureSamples([]),null);
  assert.equal(measureSamples([1,NaN]),null);
  assert.equal(measureSamples([1.2]).clipped,true);
});
test('AE-003: actual graph compiler reads console values and honors main assign, mute and patch',()=>{
  const state=nominalState();
  assert.deepEqual(compileTestPath(state),{sourceGate:1,channelFader:1,channelMute:1,mainAssign:1,mainFader:1,mainMute:1});
  state.console.channels['in:01'].parameters['channel.faderDb']=-6;
  state.console.channels['main:LR'].parameters['channel.faderDb']='-inf';
  state.console.channels['in:01'].parameters['channel.mainAssign']=false;
  state.console.channels['in:01'].parameters['channel.muted']=true;
  state.console.routing.inputSources['in:01']={sourceId:'port:local-in:02',component:'mono'};
  const p=compileTestPath(state);
  assert.equal(p.sourceGate,0);
  assert.ok(Math.abs(p.channelFader-dbToGain(-6))<1e-12);
  assert.equal(p.mainFader,0);assert.equal(p.mainAssign,0);assert.equal(p.channelMute,0);
});
test('AE-004: initial development state is silent, and group mute reason suppresses path',()=>{
  const s=createInitialState();
  assert.equal(compileTestPath(s).channelFader,0);
  assert.equal(compileTestPath(s).mainFader,0);
  const c=nominalState();
  c.console.muteGroups['mute:01'].memberIds=['in:01'];
  c.console.muteGroups['mute:01'].parameters['muteGroup.active']=true;
  assert.equal(compileTestPath(c).channelMute,0);
});
test('AE-005: graph wiring, genuine analyser buffers and bounded final output configuration',()=>{
  const ctx=new FakeContext(), graph=createTestGraph(ctx);
  const chain=[];let node=ctx.oscillator();
  while(node){chain.push(node.kind);node=node.connections[0];}
  assert.deepEqual(chain,['oscillator','gain','gain','analyser','gain','gain','analyser','gain','gain','gain','analyser','gain','ceiling','analyser','destination']);
  assert.equal(ctx.oscillator().frequency.value,1000);
  assert.equal(ctx.gains()[0].gain.value,TEST_SIGNAL.peak);
  assert.equal(ctx.analysers().length,4);
  assert.ok(ctx.analysers().every(n=>n.fftSize===METER_WINDOW));
  assert.equal(ctx.gains().at(-1).gain.value,0);
  graph.apply(compileTestPath(nominalState()),1,{immediate:true});graph.start();
  assert.equal(ctx.gains().at(-1).gain.value,MAX_LISTEN_GAIN);
  const ceiling=ctx.nodes.find(n=>n.kind==='ceiling');
  assert.ok(ceiling.curve.every(v=>Math.abs(v)<=OUTPUT_PEAK_CEILING+1e-6));
  assert.equal(graph.measure(),null);
  ctx.currentTime=0.2;
  ctx.analysers()[0].pcm=.12;ctx.analysers()[1].pcm=.05;
  const m=graph.measure();
  assert.ok(Math.abs(m[TAP_IDS.input].peak-.12)<1e-7);
  assert.ok(Math.abs(m[TAP_IDS.channel].peak-.05)<1e-7);
  graph.dispose();graph.dispose();
  assert.equal(ctx.oscillator().stops,1);
  assert.ok(ctx.nodes.every(n=>n.disconnects===1));
});
test('AE-006: graph creation failure cleans up partially created nodes',()=>{
  const ctx=new FakeContext({creationError:true});
  assert.throws(()=>createTestGraph(ctx),/analyser creation failed/);
  assert.ok(ctx.nodes.every(n=>n.disconnects===1));
});
test('AE-007: no AudioContext until explicit start; start and stop lifecycle',async()=>{
  const {engine,contexts}=fixture();
  assert.equal(contexts.length,0);assert.equal(engine.getStatus().status,'idle');
  assert.equal(engine.readTelemetry().valid,false);
  const pending=engine.start();
  assert.equal(contexts.length,1);assert.equal(contexts[0].resumeCalls,1);
  assert.equal((await pending).status,'running');
  assert.equal(contexts[0].oscillator().starts,1);
  await engine.start();assert.equal(contexts.length,1);
  assert.equal(contexts[0].oscillator().starts,1);
  assert.equal((await engine.stop()).status,'stopped');
  assert.equal(contexts[0].closeCalls,1);assert.equal(contexts[0].oscillator().stops,1);
  assert.equal(engine.getStatus().appliedRevision,null);assert.equal(engine.readTelemetry().valid,false);
  await close(engine);
});
test('AE-008: revision acknowledgement waits for smoothing and meter window',async()=>{
  const {engine,contexts,store}=fixture();
  await engine.start();const ctx=contexts[0];
  assert.equal(engine.getStatus().scheduledRevision,0);
  assert.equal(engine.readTelemetry().reason,'settling');
  ctx.currentTime=0.2;let read=engine.readTelemetry();
  assert.equal(read.valid,true);assert.equal(read.appliedRevision,0);
  const before=ctx.gains()[2].gain.calls.length;
  assert.equal(set(store,'in:01','channel.faderDb',-6).ok,true);
  assert.equal(ctx.gains()[2].gain.value,dbToGain(-6));
  assert.ok(ctx.gains()[2].gain.calls.length>before);
  read=engine.readTelemetry();
  assert.equal(read.valid,false);assert.equal(read.scheduledRevision,1);assert.equal(read.appliedRevision,0);
  ctx.currentTime+=SMOOTH_SECONDS+(METER_WINDOW+256)/ctx.sampleRate+.001;
  assert.equal(engine.readTelemetry().appliedRevision,1);
  await close(engine);
});
test('AE-009: navigation/noop/rejection does not reschedule gains; graph reused',async()=>{
  const {engine,contexts,store}=fixture();await engine.start();const ctx=contexts[0];ctx.currentTime=.2;engine.readTelemetry();
  const calls=ctx.gains().map(n=>n.gain.calls.length);
  store.dispatch({type:'bank.select',actor:'user',side:'left',layer:'inputs-17-32'});
  assert.equal(engine.readTelemetry().appliedRevision,1);
  set(store,'in:01','channel.faderDb',0);set(store,'in:01','channel.faderDb',999);
  assert.deepEqual(ctx.gains().map(n=>n.gain.calls.length),calls);
  assert.equal(contexts.length,1);assert.equal(ctx.oscillator().starts,1);
  await close(engine);
});
test('AE-010: mute and main assignment apply independent gains; listen level is runtime only',async()=>{
  const {engine,contexts,store}=fixture();await engine.start();const ctx=contexts[0];
  assert.equal(ctx.gains().at(-1).gain.value,MAX_LISTEN_GAIN*DEFAULT_LISTEN_LEVEL);
  const before=store.getState();
  assert.equal(engine.setListeningLevel(1),true);
  assert.equal(ctx.gains().at(-1).gain.value,MAX_LISTEN_GAIN);
  assert.equal(engine.setListeningLevel(2),false);
  assert.equal(engine.setListeningLevel(NaN),false);
  assert.equal(store.getState(),before);
  set(store,'in:01','channel.muted',true);assert.equal(ctx.gains()[3].gain.value,0);
  set(store,'in:01','channel.muted',false);assert.equal(ctx.gains()[3].gain.value,1);
  set(store,'in:01','channel.mainAssign',false);assert.equal(ctx.gains()[4].gain.value,0);
  set(store,'main:LR','channel.muted',true);assert.equal(ctx.gains()[6].gain.value,0);
  await close(engine);
});
test('AE-011: restore with different physical source silences the limited test path',async()=>{
  const {engine,contexts,store}=fixture();await engine.start();
  const state=nominalState();state.console.routing.inputSources['in:01']={sourceId:'port:local-in:02',component:'mono'};
  assert.equal(store.dispatch({type:'project.restore',actor:'user',json:serializeState(state)}).ok,true);
  assert.equal(contexts[0].gains()[1].gain.value,0);
  assert.equal(engine.getStatus().scheduledRevision,1);
  await close(engine);
});
test('AE-012: resume failure is a fault, no fabricated samples, disconnected and closed',async()=>{
  const {engine,contexts}=fixture({context:{resumeError:new Error('blocked')}});
  assert.equal((await engine.start()).status,'fault');
  assert.equal(engine.getStatus().error,'blocked');
  assert.equal(contexts[0].closeCalls,1);
  assert.ok(contexts[0].nodes.every(n=>n.disconnects===1));
  assert.equal(engine.readTelemetry().valid,false);
  await close(engine);
});
test('AE-013: stop during pending start cannot restart sound',async()=>{
  const waiting=deferred(),{engine,contexts}=fixture({context:{resumeDeferred:waiting}});
  const starting=engine.start();assert.equal(engine.getStatus().status,'starting');
  await engine.stop();waiting.resolve();await starting;
  assert.equal(engine.getStatus().status,'stopped');
  assert.equal(contexts[0].oscillator().starts,0);
  assert.equal(contexts[0].closeCalls,1);
  await close(engine);
});
test('AE-014: late completion of a prior context does not replace a newer running graph',async()=>{
  const store=createConsoleStore({initialState:nominalState()}), first=deferred(), contexts=[];
  const engine=createAudioEngine({store,createContext:()=>{const c=new FakeContext(contexts.length?{}:{resumeDeferred:first});contexts.push(c);return c;}});
  const pending=engine.start();await engine.stop();await engine.start();
  first.resolve();await pending;
  assert.equal(engine.getStatus().status,'running');
  assert.equal(contexts[0].oscillator().starts,0);assert.equal(contexts[1].oscillator().starts,1);
  await close(engine);
});
test('AE-015: suspended audio is not valid telemetry; explicit resume reuses graph',async()=>{
  const {engine,contexts}=fixture();await engine.start();const ctx=contexts[0];ctx.currentTime=.2;
  assert.equal(engine.readTelemetry().valid,true);
  ctx.state='suspended';
  assert.equal(engine.getStatus().status,'suspended');assert.equal(engine.readTelemetry().valid,false);
  await engine.start();assert.equal(ctx.oscillator().starts,1);assert.equal(contexts.length,1);
  assert.equal(engine.readTelemetry().reason,'settling');
  await close(engine);
});
test('AE-016: invalid PCM does not become false digital silence',async()=>{
  const {engine,contexts}=fixture({context:{badAnalyser:true}});await engine.start();contexts[0].currentTime=.2;
  const r=engine.readTelemetry();
  assert.equal(r.valid,false);assert.equal(r.taps,null);assert.equal(r.reason,'invalid-samples');assert.equal(r.appliedRevision,null);
  await close(engine);
});
test('AE-017: disposal unsubscribes and prevents future audio activation',async()=>{
  const {engine,contexts,store}=fixture();await engine.start();await engine.dispose();
  const calls=contexts[0].gains()[2].gain.calls.length;
  set(store,'in:01','channel.faderDb',-7);
  await engine.start();
  assert.equal(contexts.length,1);assert.equal(contexts[0].gains()[2].gain.calls.length,calls);
  assert.equal(engine.setListeningLevel(.5),false);
});
test('AE-018: offline runner reports unavailable rather than a false pass without Web Audio',async()=>{
  const result=await runOfflineChecks(null);
  assert.deepEqual(result,{available:false,results:[]});
});

test('AE-019: gain scheduling error fails closed while accepted console state is retained',async()=>{
  const {engine,contexts,store}=fixture();await engine.start();const ctx=contexts[0];
  ctx.gains()[2].gain.linearRampToValueAtTime=()=>{throw new Error('parameter scheduling failed');};
  const r=set(store,'in:01','channel.faderDb',-4);
  assert.equal(r.ok,true);
  assert.equal(store.getState().console.channels['in:01'].parameters['channel.faderDb'],-4);
  assert.equal(engine.getStatus().status,'fault');
  assert.equal(engine.getStatus().appliedRevision,null);
  assert.equal(ctx.closeCalls,1);
  assert.ok(ctx.nodes.every(n=>n.disconnects===1));
  assert.equal(engine.readTelemetry().valid,false);
  await close(engine);
});
test('AE-020: repeated start while resume pending reuses the same promise and context',async()=>{
  const waiting=deferred(),{engine,contexts}=fixture({context:{resumeDeferred:waiting}});
  const a=engine.start(), b=engine.start();
  assert.equal(a,b);
  assert.equal(contexts.length,1);assert.equal(contexts[0].resumeCalls,1);
  waiting.resolve();await a;
  assert.equal(contexts[0].oscillator().starts,1);
  await close(engine);
});
