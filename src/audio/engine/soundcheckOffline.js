import { createMonitorLimiter } from '../dsp/monitorLimiter.js';
import { generateDemoStems,generateNoise,DEMO_TRACKS } from '../sources/virtualSources.js';
import { createDemoState } from '../sources/demoPreset.js';
import { createInitialState } from '../../core/state/initialState.js';
import { compileRoutingPlan } from './routingPlan.js';
import { prepareRoutingContext,createRoutingGraph,MAX_DEMO_LISTEN_GAIN } from './routingGraph.js';
import { MAX_LISTEN_GAIN,OUTPUT_PEAK_CEILING } from './testPath.js';
import { dbToGain } from '../dsp/levels.js';

const calibration=.5;
const evaluate=(actual,expected)=>{
  let signal=0,error=0,peak=0;
  for(let i=0;i<actual.length;i++){
    signal+=expected[i]**2;error+=(actual[i]-expected[i])**2;peak=Math.max(peak,Math.abs(actual[i]));
  }
  return {passed:signal>1e-9&&Math.sqrt(error/Math.max(signal,1e-9))<.035&&peak<=OUTPUT_PEAK_CEILING+1e-6,
    errorRms:Math.sqrt(error/actual.length),peak};
};
export async function runSoundcheckOfflineChecks(Ctx=globalThis.OfflineAudioContext??globalThis.webkitOfflineAudioContext){
  if(typeof Ctx!=='function')return {available:false,results:[]};
  const results=[];
  for(const sampleRate of [44100,48000]){
    const count=Math.floor(sampleRate*.55),stems=generateDemoStems(sampleRate);
    for(const name of ['demo full mix','demo Bass isolated','demo direct Card 9','white noise','pink noise']){
      let graph;
      const id=sampleRate+' '+name;
      try{
        const demo=name.startsWith('demo'),mode=demo?'demo':name.split(' ')[0];
        const ctx=new Ctx(2,count,sampleRate),state=demo?createDemoState():createInitialState();
        let listenTarget='main:LR',expected=[new Float32Array(count),new Float32Array(count)];
        if(demo){
          if(name==='demo direct Card 9'){
            state.console.routing.digitalBlocks['card-out']['09']='port:local-in:09';listenTarget='port:card-out:09';
            for(const data of expected)for(let i=0;i<count;i++)data[i]=stems[8][i]*MAX_DEMO_LISTEN_GAIN*calibration;
          }else{
            for(let k=0;k<DEMO_TRACKS.length;k++){
              const t=DEMO_TRACKS[k],p=state.console.channels[t.channelId].parameters;
              if(name==='demo Bass isolated'&&k!==8){p['channel.muted']=true;continue;}
              const g=dbToGain(t.levelDb)*MAX_DEMO_LISTEN_GAIN*calibration,theta=Math.PI*(t.pan+1)/4;
              for(let i=0;i<count;i++){expected[0][i]+=stems[k][i]*g*Math.cos(theta);expected[1][i]+=stems[k][i]*g*Math.sin(theta);}
            }
          }
        }else{
          const p=state.console.channels['in:01'].parameters;p['channel.faderDb']=0;p['channel.mainAssign']=true;
          state.console.channels['main:LR'].parameters['channel.faderDb']=0;
          const ref=generateNoise(mode,sampleRate);
          for(const data of expected)for(let i=0;i<count;i++)data[i]=ref[i]*MAX_LISTEN_GAIN*calibration/Math.sqrt(2);
        }
        const limited=[new Float32Array(count),new Float32Array(count)];
        createMonitorLimiter(sampleRate).process(expected[0],expected[1],limited[0],limited[1]);
        expected=limited;
        await prepareRoutingContext(ctx);graph=createRoutingGraph(ctx);graph.apply(compileRoutingPlan(state,{testPort:'port:local-in:01',listenTarget,sourceMode:mode}),calibration,{immediate:true});graph.start();
        const rendered=await ctx.startRendering(),skip=256;
        const comparisons=[0,1].map(i=>evaluate(rendered.getChannelData(i).subarray(skip),expected[i].subarray(skip)));
        results.push({id,passed:comparisons.every(c=>c.passed),comparisons});
      }catch(error){results.push({id,passed:false,error:String(error.message??error)});}
      finally{graph?.dispose();}
    }
  }
  return {available:true,results};
}
