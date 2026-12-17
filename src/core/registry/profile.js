/** Preliminary teaching profile. This is NOT a factory preset or a measured firmware profile. */
export const PROFILE = Object.freeze({
  id: 'x32-fullsize-development',
  version: 1,
  model: 'X32 full-size',
  firmware: null,
  expansionCard: 'X-USB (virtual)',
  verificationStatus: 'development-only',
  counts: Object.freeze({
    input: 32, aux: 8, fxReturn: 8, bus: 16, matrix: 6,
    main: 2, dca: 8, fx: 8, muteGroup: 6,
  }),
});
export const SCHEMA_VERSION = 6;
export const NEG_INF = '-inf';
