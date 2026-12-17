import { MONITOR_MAX_GAIN, MONITOR_CEILING } from '../dsp/monitorLimiter.js';
import { resolveChannelSource } from '../../core/routing/model.js';
import { dbToGain } from '../dsp/levels.js';
import { selectEffectiveMute } from '../../core/selectors/bindings.js';

export const TEST_SIGNAL = Object.freeze({ frequencyHz: 1000, peak: 0.125, waveform: 'sine' });
export const MAX_LISTEN_GAIN = MONITOR_MAX_GAIN;
export const OUTPUT_PEAK_CEILING = MONITOR_CEILING;
export const DEFAULT_LISTEN_LEVEL = 0.2;
export const TAP_IDS = Object.freeze({
  input: 'lab:in:01:pre-fader',
  channel: 'lab:in:01:post-fader',
  main: 'lab:main:LR:post-fader',
  output: 'lab:browser-output',
});
export const TEST_PATH_ID = 'lab-ch1-main-lr';
export const isListenLevel = (value) => typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 1;

/**
 * First vertical slice only. Mono diagnostic path to browser output.
 * No general routing, pan law, HA/trim, EQ/dynamics or DCA level model yet.
 */
export function compileTestPath(state) {
  const console = state.console;
  const channel = console.channels['in:01'], main = console.channels['main:LR'];
  const source = resolveChannelSource(state,'in:01');
  const connected = source?.sourceId === 'port:local-in:01' && source.component === 'mono';
  return Object.freeze({
    sourceGate: connected ? 1 : 0,
    channelFader: dbToGain(channel.parameters['channel.faderDb']),
    channelMute: selectEffectiveMute(state, 'in:01').muted ? 0 : 1,
    mainAssign: channel.parameters['channel.mainAssign'] ? 1 : 0,
    mainFader: dbToGain(main.parameters['channel.faderDb']),
    mainMute: selectEffectiveMute(state, 'main:LR').muted ? 0 : 1,
  });
}
