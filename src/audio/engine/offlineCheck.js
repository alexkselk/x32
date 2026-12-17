import { createInitialState } from '../../core/state/index.js';
import { compileTestPath, TEST_SIGNAL, MAX_LISTEN_GAIN, OUTPUT_PEAK_CEILING } from './testPath.js';
import { createTestGraph } from './testGraph.js';
import { measureSamples } from '../dsp/levels.js';

function setup(state) {
  state.console.channels['in:01'].parameters['channel.faderDb'] = 0;
  state.console.channels['in:01'].parameters['channel.mainAssign'] = true;
  state.console.channels['main:LR'].parameters['channel.faderDb'] = 0;
  return state;
}
const CALIBRATION_LEVEL=.2;
async function render(OfflineAudioContext, sampleRate, change, level=CALIBRATION_LEVEL) {
  const context = new OfflineAudioContext(2, sampleRate / 5, sampleRate);
  const state = setup(createInitialState());
  change(state);
  const graph = createTestGraph(context);
  try {
    graph.apply(compileTestPath(state), level, { immediate:true });
    graph.start();
    const buffer = await context.startRendering();
    const channels = [0,1].map(i => measureSamples(buffer.getChannelData(i).subarray(sampleRate/10)));
    if (channels.some(x=>x===null)) throw new Error('Invalid offline PCM');
    return channels;
  } finally { graph.dispose(); }
}

/** Actual browser PCM tests; do not connect to a real output. */
export async function runOfflineChecks(OfflineAudioContext=globalThis.OfflineAudioContext ?? globalThis.webkitOfflineAudioContext) {
  if (typeof OfflineAudioContext !== 'function') return { available:false, results:[] };
  const results=[];
  for (const rate of [44100,48000]) {
    const nominal=TEST_SIGNAL.peak*MAX_LISTEN_GAIN*CALIBRATION_LEVEL;
    const cases=[
      { name:'unity', change:()=>{}, expected:nominal },
      { name:'fader -6 dB', change:s=>s.console.channels['in:01'].parameters['channel.faderDb']=-6, expected:nominal*10**(-6/20) },
      { name:'main -6 dB', change:s=>s.console.channels['main:LR'].parameters['channel.faderDb']=-6, expected:nominal*10**(-6/20) },
      { name:'channel mute', change:s=>s.console.channels['in:01'].parameters['channel.muted']=true, expected:0 },
      { name:'main assign off', change:s=>s.console.channels['in:01'].parameters['channel.mainAssign']=false, expected:0 },
      { name:'main mute', change:s=>s.console.channels['main:LR'].parameters['channel.muted']=true, expected:0 },
      { name:'wrong source', change:s=>s.console.routing.inputSources['in:01']={sourceId:'port:local-in:02',component:'mono'}, expected:0 },
      { name:'group mute', change:s=>{s.console.muteGroups['mute:01'].memberIds=['in:01'];s.console.muteGroups['mute:01'].parameters['muteGroup.active']=true;}, expected:0 },
      { name:'maximum level', change:s=>{s.console.channels['in:01'].parameters['channel.faderDb']=10;s.console.channels['main:LR'].parameters['channel.faderDb']=10;}, expected:nominal*10 },
      { name:'listen off', change:()=>{}, expected:0, level:0 },
    ];
    for (const item of cases) {
      const id=`${rate} ${item.name}`;
      try {
        const readings=await render(OfflineAudioContext,rate,item.change,item.level);
        const expectedRms=item.expected/Math.sqrt(2);
        // Peak sampling of a sine at 44.1 kHz is not necessarily exactly at its crest.
        const passed=readings.every(m=>m.peak<=OUTPUT_PEAK_CEILING+1e-6 &&
          (item.expected===0 ? m.peak<=1e-5 : Math.abs(20*Math.log10(m.rms/expectedRms))<=0.1));
        results.push({id,passed,expectedRms,readings});
      } catch(error) { results.push({id,passed:false,error:String(error.message ?? error)}); }
    }
  }
  return {available:true,results};
}
