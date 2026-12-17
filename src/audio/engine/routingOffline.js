import { createInitialState } from '../../core/state/index.js';
import { assignment } from '../../core/routing/model.js';
import { compileRoutingPlan } from './routingPlan.js';
import { prepareRoutingContext,createRoutingGraph } from './routingGraph.js';
import { measureSamples } from '../dsp/levels.js';
import { MAX_LISTEN_GAIN, TEST_SIGNAL } from './testPath.js';

const set=(s,id,p,v)=>{s.console.channels[id].parameters['channel.'+p]=v;};
const send=(s,id,bus,tap='pre-fader',level=0)=>{const p=s.console.sends[`send:${id}>${bus}`].parameters;p['send.tap']=tap;p['send.levelDb']=level;};
const source=(s,id,src)=>{s.console.routing.inputSources[id]={sourceId:src,component:'mono'};};
const main=(s,id='in:01')=>{set(s,id,'faderDb',0);set(s,id,'mainAssign',true);set(s,'main:LR','faderDb',0);};
const bus=(s,id='in:01',tap='pre-fader')=>{send(s,id,'bus:01',tap);set(s,'bus:01','faderDb',0);};
const out=(s,src,tap='post-fader',delayMs=0,delayEnabled=false)=>{s.console.routing.outputAssignments['out:01']=assignment(src,'mono',tap,delayMs,delayEnabled);};
export async function runRoutingOfflineChecks(Ctx=globalThis.OfflineAudioContext??globalThis.webkitOfflineAudioContext){
  if(typeof Ctx!=='function')return {available:false,results:[]};
  const calibration=.5,base=TEST_SIGNAL.peak*MAX_LISTEN_GAIN*calibration,center=base/Math.sqrt(2);
  const xlr='port:xlr-out:01';
  const cases=[
    {name:'Main LR center',setup:s=>main(s),expected:[center,center]},
    {name:'Main LR pan left',setup:s=>{main(s);set(s,'in:01','pan',-1);},expected:[base,0]},
    {name:'CH32 individual patch',setup:s=>{source(s,'in:32','port:local-in:01');main(s,'in:32');},expected:[center,center]},
    {name:'AES50-A block',setup:s=>{main(s);s.console.routing.inputBlocks['01']='port:aes50-a-in:17';},testPort:'port:aes50-a-in:17',expected:[center,center]},
    {name:'wrong patched input',setup:s=>{main(s);s.console.routing.inputBlocks['01']='port:aes50-a-in:17';},expected:[0,0]},
    {name:'Bus pre-fader at -inf',setup:s=>bus(s),listenTarget:xlr,expected:[base,base]},
    {name:'Bus post-fader at -inf',setup:s=>bus(s,'in:01','post-fader'),listenTarget:xlr,expected:[0,0]},
    {name:'Bus post-fader -6 dB',setup:s=>{bus(s,'in:01','post-fader');set(s,'in:01','faderDb',-6);},listenTarget:xlr,expected:[base*10**(-6/20),base*10**(-6/20)]},
    {name:'Bus coherent sum +6 dB',setup:s=>{bus(s);source(s,'in:02','port:local-in:01');bus(s,'in:02');},listenTarget:xlr,expected:[base*2,base*2]},
    {name:'Bus-to-input chain',setup:s=>{bus(s);source(s,'in:02','bus:01');main(s,'in:02');},expected:[center,center]},
    {name:'XLR direct pre-fader',setup:s=>out(s,'in:01','pre-fader'),listenTarget:xlr,expected:[base,base]},
    {name:'XLR direct post-fader',setup:s=>out(s,'in:01'),listenTarget:xlr,expected:[0,0]},
    {name:'XLR block remap',setup:s=>{bus(s);s.console.routing.xlrPatch[xlr]='out:05';},listenTarget:xlr,expected:[0,0]},
    {name:'Card direct digital',setup:s=>{s.console.routing.digitalBlocks['card-out']['01']='port:local-in:01';},listenTarget:'port:card-out:01',expected:[base,base]},
    {name:'P16 via AES50-B',setup:s=>{s.console.routing.p16Assignments['port:p16-out:01']=assignment('in:01','mono','pre-fader');s.console.routing.digitalBlocks['aes50-b-out']['01']='port:p16-out:01';},listenTarget:'port:aes50-b-out:01',expected:[base,base]},
    {name:'Analog delay enabled',setup:s=>out(s,'in:01','pre-fader',50,true),listenTarget:xlr,expected:[base,base],early:0},
    {name:'Analog delay disabled',setup:s=>out(s,'in:01','pre-fader',50,false),listenTarget:xlr,expected:[base,base],early:base},
    {name:'Aux direct independent',setup:s=>{s.console.routing.auxAssignments['port:aux-out:01']=assignment('in:01','mono','pre-fader');},listenTarget:'port:aux-out:01',expected:[base,base]},
    {name:'Matrix pre bus master',setup:s=>{send(s,'in:01','bus:01');const p=s.console.sends['send:bus:01>matrix:01'].parameters;p['send.levelDb']=0;p['matrixSend.tap']='pre-fader';set(s,'matrix:01','faderDb',0);},listenTarget:'matrix:01',expected:[base,base]},
    {name:'Matrix post bus master muted by fader',setup:s=>{send(s,'in:01','bus:01');s.console.sends['send:bus:01>matrix:01'].parameters['send.levelDb']=0;set(s,'matrix:01','faderDb',0);},listenTarget:'matrix:01',expected:[0,0]},
    {name:'Main LR to mono Matrix',setup:s=>{main(s);s.console.sends['send:main:LR>matrix:01'].parameters['send.levelDb']=0;set(s,'matrix:01','faderDb',0);},listenTarget:'matrix:01',expected:[center,center]},
    {name:'Main C independent of LR',setup:s=>{set(s,'in:01','faderDb',0);set(s,'in:01','monoAssign',true);set(s,'main:C','faderDb',0);},listenTarget:'main:C',expected:[base,base]},

  ];
  const results=[];
  for(const rate of [44100,48000])for(const item of cases){
    let graph;
    const id=rate+' '+item.name;
    try{
      const ctx=new Ctx(2,Math.round(rate*.2),rate),state=createInitialState();item.setup(state);
      await prepareRoutingContext(ctx);graph=createRoutingGraph(ctx);graph.apply(compileRoutingPlan(state,{testPort:item.testPort??'port:local-in:01',listenTarget:item.listenTarget??'main:LR'}),calibration,{immediate:true});graph.start();
      const buffer=await ctx.startRendering();
      const match=(m,peak)=>m&&(peak===0?m.peak<1e-5:Math.abs(20*Math.log10(m.rms/(peak/Math.sqrt(2))))<.15);
      const readings=[0,1].map(i=>measureSamples(buffer.getChannelData(i).subarray(Math.round(rate*.1))));
      let passed=readings.every((m,i)=>match(m,item.expected[i]));
      if(item.early!==undefined)passed=passed&&[0,1].every(i=>match(measureSamples(buffer.getChannelData(i).subarray(Math.round(rate*.01),Math.round(rate*.03))),item.early));
      results.push({id,passed,readings});
    }catch(error){results.push({id,passed:false,error:String(error.message??error)});}
    finally{graph?.dispose();}
  }
  return {available:true,results};
}
