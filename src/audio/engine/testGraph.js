import { measureSamples } from '../dsp/levels.js';
import { TEST_SIGNAL, TAP_IDS, MAX_LISTEN_GAIN, OUTPUT_PEAK_CEILING, isListenLevel } from './testPath.js';

export const METER_WINDOW = 2048;
export const SMOOTH_SECONDS = 0.015;
const renderQuantumAllowance = 256;
const parameters = ['sourceGate','channelFader','channelMute','mainAssign','mainFader','mainMute'];

// A final sample ceiling, not the simulated console dynamics or an SPL guarantee.
function ceilingCurve() {
  const curve = new Float32Array(4097);
  for (let i = 0; i < curve.length; i++) {
    const x = 2 * i / (curve.length - 1) - 1;
    curve[i] = Math.max(-OUTPUT_PEAK_CEILING, Math.min(OUTPUT_PEAK_CEILING, x));
  }
  return curve;
}
function setTarget(param, value, now, immediate) {
  if (immediate) {
    param.cancelScheduledValues(now);
    param.setValueAtTime(value, now);
  } else {
    if (typeof param.cancelAndHoldAtTime === 'function') param.cancelAndHoldAtTime(now);
    else {
      const current = param.value;
      param.cancelScheduledValues(now);
      param.setValueAtTime(current, now);
    }
    param.linearRampToValueAtTime(value, now + SMOOTH_SECONDS);
  }
}

/** AudioContext and OfflineAudioContext use the same graph construction. */
export function createTestGraph(context) {
  const nodes = [];
  let oscillator, started = false, disposed = false;
  const cleanup = () => {
    if (disposed) return;
    disposed = true;
    if (started) { try { oscillator.stop(); } catch { /* already stopped */ } }
    for (const node of [...nodes].reverse()) { try { node.disconnect(); } catch { /* best effort */ } }
  };
  const make = (factory) => { const node = factory(); nodes.push(node); return node; };
  const gain = (initial=0) => {
    const node = make(() => context.createGain());
    node.gain.value = initial;
    return node;
  };
  const taps = new Map(), gains = new Map(), scheduled = new Map();
  let readyAt = Infinity;
  try {
    oscillator = make(() => context.createOscillator());
    oscillator.type = TEST_SIGNAL.waveform;
    oscillator.frequency.value = TEST_SIGNAL.frequencyHz;
    const inputAmplitude = gain(TEST_SIGNAL.peak);
    for (const name of parameters) gains.set(name, gain());
    const meter = (id) => {
      const node = make(() => context.createAnalyser());
      node.fftSize = METER_WINDOW;
      taps.set(id, { node, samples: new Float32Array(METER_WINDOW) });
      return node;
    };
    const inputTap = meter(TAP_IDS.input), channelTap = meter(TAP_IDS.channel), mainTap = meter(TAP_IDS.main);
    const listenGain = gain();
    gains.set('listenGain', listenGain);
    const ceiling = make(() => context.createWaveShaper());
    ceiling.curve = ceilingCurve();
    ceiling.oversample = 'none';
    const outputTap = meter(TAP_IDS.output);
    const path = [oscillator, inputAmplitude, gains.get('sourceGate'), inputTap,
      gains.get('channelFader'), gains.get('channelMute'), channelTap, gains.get('mainAssign'),
      gains.get('mainFader'), gains.get('mainMute'), mainTap, listenGain, ceiling, outputTap, context.destination];
    for (let i = 0; i < path.length - 1; i++) path[i].connect(path[i + 1]);

    return Object.freeze({
      /** Initial silent graph, then smooth only changed controls. */
      apply(plan, listeningLevel, { immediate=false }={}) {
        if (disposed) throw new Error('Graph disposed');
        if (!isListenLevel(listeningLevel)) throw new RangeError('Invalid listening level');
        const values = { ...plan, listenGain: MAX_LISTEN_GAIN * listeningLevel };
        for (const name of gains.keys()) {
          const value = values[name];
          if (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value > 10 ** (10 / 20))
            throw new RangeError('Unsafe or invalid gain');
        }
        let changed = false;
        const now = context.currentTime;
        for (const [name, node] of gains) {
          if (scheduled.has(name) && scheduled.get(name) === values[name]) continue;
          setTarget(node.gain, values[name], now, immediate);
          scheduled.set(name, values[name]);
          changed = true;
        }
        // Meter window must be filled with post-change samples before assigning a revision.
        if (changed) readyAt = now + (immediate ? 0 : SMOOTH_SECONDS) + (METER_WINDOW + renderQuantumAllowance) / context.sampleRate;
        return { changed, readyAt };
      },
      start() {
        if (disposed) throw new Error('Graph disposed');
        if (!started) {
          oscillator.start(context.currentTime);
          started = true;
        }
        // Explicit resume also requires a fresh measurement window.
        readyAt = Math.max(readyAt, context.currentTime + (METER_WINDOW + renderQuantumAllowance) / context.sampleRate);
      },
      isReady() { return started && !disposed && context.currentTime >= readyAt; },
      measure() {
        if (!this.isReady()) return null;
        const readings = {};
        for (const [id, tap] of taps) {
          tap.node.getFloatTimeDomainData(tap.samples);
          const measurement = measureSamples(tap.samples);
          if (!measurement) return null;
          readings[id] = measurement;
        }
        return readings;
      },
      dispose: cleanup,
    });
  } catch (error) {
    cleanup();
    throw error;
  }
}
