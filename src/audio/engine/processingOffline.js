import { monitorLookaheadSamples } from '../dsp/monitorLimiter.js';
import { createInitialState } from '../../core/state/initialState.js';
import { assignment } from '../../core/routing/model.js';
import { createRoutingGraph,prepareRoutingContext } from './routingGraph.js';
import { compileRoutingPlan } from './routingPlan.js';
import { TEST_SIGNAL,MAX_LISTEN_GAIN } from './testPath.js';
import { measureSamples } from '../dsp/levels.js';
import { bandCoefficients,responseDb } from '../dsp/channelDSP.js';

export async function runProcessingOfflineChecks(Ctx=globalThis.OfflineAudioContext??globalThis.webkitOfflineAudioContext){
  if(typeof Ctx!=='function')return {available:false,results:[]};
  const calibration=.2;
  const items=[
    ['HA +6 dB',(_,s)=>s.console.headAmps['port:local-in:01'].parameters['headAmp.gainDb']=6,6],
    ['Trim -6 dB',p=>p['channel.trimDb']=-6,-6],
    ['Polarity Ø',p=>p['channel.polarityInverted']=true,0,'negative'],
    ['HPF active',p=>{p['channel.hpfEnabled']=true;p['channel.hpfHz']=400;},rate=>responseDb(bandCoefficients('low-cut',400,0,1,rate),1000,rate)],
    ['EQ +12 dB at 1 kHz',p=>{p['eq.enabled']=true;p['eq.2.frequencyHz']=1000;p['eq.2.gainDb']=12;},12],
    ['EQ bypass preserves settings',p=>{p['eq.2.frequencyHz']=1000;p['eq.2.gainDb']=12;},0],
    ['Gate closed -30 dB',p=>{p['gate.enabled']=true;p['gate.thresholdDb']=-10;p['gate.rangeDb']=30;p['gate.releaseMs']=20;},-30],
    ['Gate open',p=>{p['gate.enabled']=true;p['gate.thresholdDb']=-35;},0],
    ['Compressor 4:1',p=>{p['dynamics.enabled']=true;p['dynamics.thresholdDb']=-30;p['dynamics.attackMs']=1;},(rate)=>-(20*Math.log10(TEST_SIGNAL.peak)+30)*.75],
    ['Compressor Mix 0%',p=>{p['dynamics.enabled']=true;p['dynamics.thresholdDb']=-40;p['dynamics.mix']=0;},0],
    ['Pre EQ tap', (p,s)=>{p['eq.enabled']=true;p['eq.2.frequencyHz']=1000;p['eq.2.gainDb']=12;s.console.routing.outputAssignments['out:01']=assignment('in:01','mono','pre-eq');},0],
    ['Pre fader tap', (p,s)=>{p['eq.enabled']=true;p['eq.2.frequencyHz']=1000;p['eq.2.gainDb']=12;s.console.routing.outputAssignments['out:01']=assignment('in:01','mono','pre-fader');},12],
    ['Shared HA coherent sum', (p,s)=>{s.console.headAmps['port:local-in:01'].parameters['headAmp.gainDb']=6;s.console.routing.inputSources['in:02']={sourceId:'port:local-in:01',component:'mono'};const p2=s.console.channels['in:02'].parameters;p2['channel.mainAssign']=true;p2['channel.faderDb']=0;p2['channel.pan']=-1;},6+20*Math.log10(2),'main']
  ];
  const results=[];
  for(const rate of [44100,48000])for(const [name,setup,expect,mode] of items){
    let graph;
    try{
      const ctx=new Ctx(2,Math.round(rate*.6),rate),s=createInitialState(),p=s.console.channels['in:01'].parameters;
      p['channel.mainAssign']=true;p['channel.faderDb']=0;p['channel.pan']=-1;s.console.channels['main:LR'].parameters['channel.faderDb']=0;
      s.console.routing.outputAssignments['out:01']=assignment('in:01','mono','pre-fader');setup(p,s);
      await prepareRoutingContext(ctx);
      graph=createRoutingGraph(ctx);graph.apply(compileRoutingPlan(s,{testPort:'port:local-in:01',listenTarget:mode==='main'?'main:LR':'port:xlr-out:01'}),calibration,{immediate:true});graph.start();
      const pcm=await ctx.startRendering(),skip=Math.round(rate*.4),data=pcm.getChannelData(0).subarray(skip);
      const m=measureSamples(data),db=20*Math.log10(m.rms/(TEST_SIGNAL.peak*MAX_LISTEN_GAIN*calibration/Math.sqrt(2)));
      const predicted=typeof expect==='function'?expect(rate):expect;
      let passed=Math.abs(db-predicted)<.35;
      if(mode==='negative'){
        let corr=0;for(let i=0;i<data.length;i++)corr+=data[i]*Math.sin(2*Math.PI*1000*(skip+i-monitorLookaheadSamples(rate))/rate);
        passed=passed&&corr<0;
      }
      results.push({id:rate+' '+name,passed,db,predicted,error:passed?undefined:'expected '+predicted.toFixed(2)+' dB, observed '+db.toFixed(2)+' dB'});
    }catch(error){results.push({id:rate+' '+name,passed:false,error:String(error.message??error)});}
    finally{graph?.dispose();}
  }
  return {available:true,results};
}
