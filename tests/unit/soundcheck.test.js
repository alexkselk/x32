import test from 'node:test';
import assert from 'node:assert/strict';
import { DEMO_TRACKS, DEMO_BPM, DEMO_BEATS, generateDemoStems,generateNoise,sourcePortsFor,SOURCE_MODES } from '../../src/audio/sources/virtualSources.js';
import {createDemoState} from '../../src/audio/sources/demoPreset.js';
import {compileRoutingPlan} from '../../src/audio/engine/routingPlan.js';
import {createRoutingGraph} from '../../src/audio/engine/routingGraph.js';
import {runSoundcheckOfflineChecks} from '../../src/audio/engine/soundcheckOffline.js';
import {validateState,createConsoleStore} from '../../src/core/state/index.js';
import {readMultitrack,readWavPrefix} from '../../src/audio/sources/multitrack.js';
import {deflateRawSync} from 'node:zlib';
import {measureSamples} from '../../src/audio/dsp/levels.js';

test('VS-001: 16 unique channels and matching distinct virtual local ports; source modes independent',()=>{
  assert.equal(DEMO_TRACKS.length,16);
  assert.equal(new Set(DEMO_TRACKS.map(t=>t.port)).size,16);
  assert.equal(new Set(DEMO_TRACKS.map(t=>t.channelId)).size,16);
  assert.deepEqual(SOURCE_MODES,['sine','white','pink','demo','jazz']);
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

// A tiny ZIP containing valid 24-bit PCM WAVs; browser decoder contract mock.
function makeWave(ch,seconds=1,rate=8000){
  const frames=seconds*rate,bytes=frames*ch*3,raw=Buffer.alloc(44+bytes+(bytes%2));
  raw.write('RIFF',0);raw.writeUInt32LE(raw.length-8,4);raw.write('WAVEfmt ',8);
  raw.writeUInt32LE(16,16);raw.writeUInt16LE(1,20);raw.writeUInt16LE(ch,22);raw.writeUInt32LE(rate,24);
  raw.writeUInt32LE(rate*ch*3,28);raw.writeUInt16LE(ch*3,32);raw.writeUInt16LE(24,34);raw.write('data',36);raw.writeUInt32LE(bytes,40);
  return raw;
}
// Real recording files are intentionally not bundled in the repo.
function makeZip(files){
  const blocks=[],catalog=[];let offset=0;
  for(const [name,value] of files){
    const filename=Buffer.from(name),raw=makeWave(value),data=deflateRawSync(raw);
    const local=Buffer.alloc(30);local.writeUInt32LE(0x04034b50);local.writeUInt16LE(20,4);local.writeUInt16LE(8,8);local.writeUInt32LE(data.length,18);local.writeUInt32LE(raw.length,22);local.writeUInt16LE(filename.length,26);
    const central=Buffer.alloc(46);central.writeUInt32LE(0x02014b50);central.writeUInt16LE(20,6);central.writeUInt16LE(8,10);central.writeUInt32LE(data.length,20);central.writeUInt32LE(raw.length,24);central.writeUInt16LE(filename.length,28);central.writeUInt32LE(offset,42);
    blocks.push(local,filename,data);catalog.push(central,filename);offset+=local.length+filename.length+data.length;
  }
  const dir=Buffer.concat(catalog),end=Buffer.alloc(22);end.writeUInt32LE(0x06054b50);end.writeUInt16LE(files.length,8);end.writeUInt16LE(files.length,10);end.writeUInt32LE(dir.length,12);end.writeUInt32LE(offset,16);
  return Buffer.concat([...blocks,dir,end]);
}
test('VS-007: local archive sort/label, independent stereo sides, common loop & rebuild phase',async()=>{
  const zip=makeZip([['take/02_Piano.wav',2],['take/01_Kick.wav',1]]);
  function buffer(ch,length,rate,amp=0){
    const channels=Array.from({length:ch},(_,i)=>new Float32Array(length).fill(amp*(i+1)));
    return {numberOfChannels:ch,length,sampleRate:rate,duration:length/rate,getChannelData:i=>channels[i]};
  }
  const decoder={decodeAudioData:async bytes=>{
    const v=new DataView(bytes),ch=v.getUint16(22,true),rate=v.getUint32(24,true),frames=v.getUint32(40,true)/(ch*3);
    return buffer(ch,frames,rate,.1*ch);
  },createBuffer:buffer};
  const archive=new Blob([zip]);archive.name='excerpt.zip';
  archive.arrayBuffer=async()=>{throw new Error('Must never load the entire archive');};
  const bank=await readMultitrack([archive],{createDecoder:()=>decoder});
  assert.deepEqual(bank.tracks.map(t=>t.label),['Kick','Piano L','Piano R']);
  assert.equal(bank.loopSeconds,1);assert.equal(bank.fileCount,2);
  assert.ok(bank.tracks.every(t=>t.buffer.getChannelData(0)[0]===0&&t.buffer.getChannelData(0).at(-1)===0));
  assert.ok(Math.abs(bank.tracks[2].buffer.getChannelData(0)[4000]-.4)<1e-6);
  const state=createDemoState(),ctx=new Context(),graph=createRoutingGraph(ctx,()=>bank);
  const opts={testPort:'port:local-in:01',listenTarget:'main:LR',sourceMode:'jazz',multitrackCount:3,multitrackVersion:1},plan=()=>compileRoutingPlan(state,opts);
  assert.deepEqual(plan().sourcePorts,['port:local-in:01','port:local-in:02','port:local-in:03']);
  graph.apply(plan(),.5,{immediate:true});graph.start();
  const a=ctx.nodes.filter(n=>n.kind==='buffer');assert.equal(a.length,3);assert.ok(a.every(n=>n.loopEnd===1&&n.starts[0][1]===0));
  ctx.currentTime=1.5;state.session.selectedChannelId='in:03';graph.apply(plan(),.5);
  const b=ctx.nodes.filter(n=>n.kind==='buffer').slice(3);
  assert.equal(b.length,3);assert.ok(b.every(n=>n.starts[0][1]===.5));graph.dispose();
});

test('VS-008: read only first minute of long 24-bit WAV; cancel stream after prefix, valid RIFF sizes',async()=>{
  const raw=makeWave(2,75),step=8192;let sent=0,cancelled=false;
  const stream=new ReadableStream({pull(controller){
    if(sent>=raw.length){controller.close();return;}
    const end=Math.min(raw.length,sent+step);controller.enqueue(raw.subarray(sent,end));sent=end;
  },cancel(){cancelled=true;}});
  const cropped=await readWavPrefix(stream,raw.length),v=new DataView(cropped);
  assert.equal(v.getUint32(4,true),cropped.byteLength-8);
  assert.equal(v.getUint32(40,true),60*8000*2*3);
  assert.ok(sent<raw.length);assert.equal(cancelled,true);
});

test('VS-009: opt-in full multitrack bypasses both 60-second truncation stages',async()=>{
  const raw=makeWave(1,75),file=new Blob([raw]);file.name='01_Kick.wav';
  function createDecoder(){
    return {decodeAudioData:async bytes=>{
      const v=new DataView(bytes),rate=v.getUint32(24,true),length=v.getUint32(40,true)/3;
      const pcm=new Float32Array(length);
      return {numberOfChannels:1,sampleRate:rate,length,duration:length/rate,getChannelData:()=>pcm};
    }};
  }
  const short=await readMultitrack([file],{createDecoder});
  const full=await readMultitrack([file],{createDecoder,full:true});
  assert.equal(short.loopSeconds,60);
  assert.equal(full.loopSeconds,75);
  assert.equal(full.tracks[0].buffer.length,75*8000);
});
