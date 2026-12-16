/** dB values from the stage-01 development registry, not a hardware fader law. */
export function dbToGain(value) {
  if (value === '-inf' || value === -Infinity) return 0;
  if (typeof value !== 'number' || !Number.isFinite(value)) throw new TypeError('Invalid dB value');
  const gain = 10 ** (value / 20);
  if (!Number.isFinite(gain)) throw new RangeError('Gain overflow');
  return gain;
}

export function amplitudeToDbfs(value) {
  if (!Number.isFinite(value) || value < 0) throw new RangeError('Invalid amplitude');
  return value === 0 ? -Infinity : 20 * Math.log10(value);
}

/** No synthetic meters: caller must supply actual PCM samples. */
export function measureSamples(samples) {
  if (!samples || !Number.isSafeInteger(samples.length) || samples.length < 1) return null;
  let peak = 0, total = 0;
  for (const sample of samples) {
    if (typeof sample !== 'number' || !Number.isFinite(sample)) return null;
    peak = Math.max(peak, Math.abs(sample));
    total += sample * sample;
  }
  if (!Number.isFinite(total)) return null;
  const rms = Math.sqrt(total / samples.length);
  return { peak, rms, peakDbfs: amplitudeToDbfs(peak), rmsDbfs: amplitudeToDbfs(rms), clipped: peak >= 1 };
}
