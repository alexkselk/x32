import { NEG_INF } from './profile.js';
const channelTypes = ['input', 'aux', 'fxReturn', 'bus', 'matrix', 'main'];

function define(parameterId, targetTypes, valueType, defaultValue, options = {}) {
  const { requirementKeys = [], range = null, values = null, ...rest } = options;
  return Object.freeze({
    parameterId, targetTypes: Object.freeze([...targetTypes]), valueType, defaultValue,
    unit: null, range: range && Object.freeze([...range]), values: values && Object.freeze([...values]),
    step: null, scale: 'linear', availability: 'by-target-type',
    persistenceScope: 'console', provenance: 'project-development-profile',
    verificationStatus: 'not-hardware-verified', requirementKeys: Object.freeze(requirementKeys),
    ...rest,
  });
}
const level = { range: [-90, 10], unit: 'dB', scale: 'fader', allowsNegativeInfinity: true };
export const PARAMETERS = Object.freeze([
  define('channel.faderDb', channelTypes, 'number', NEG_INF, { ...level, requirementKeys: ['03:FDR-005', '08:MAIN-005'] }),
  define('channel.muted', channelTypes, 'boolean', false, { requirementKeys: ['03:CHS-001'] }),
  define('channel.mainAssign', ['input', 'aux', 'fxReturn', 'bus'], 'boolean', false, { requirementKeys: ['08:MAIN-001'] }),
  define('channel.pan', ['input', 'aux', 'fxReturn', 'bus'], 'number', 0, { range: [-1, 1], requirementKeys: ['08:MAIN-003'] }),
  define('channel.trimDb', ['input'], 'number', 0, { range: [-12, 12], unit: 'dB', requirementKeys: ['05:GAIN-002', '14:AC-EXT-012'] }),
  define('channel.polarityInverted', ['input'], 'boolean', false, { requirementKeys: ['05:PRE-003'] }),
  define('headAmp.gainDb', ['headAmp'], 'number', 0, { range: [-12, 60], unit: 'dB', requirementKeys: ['05:GAIN-001'] }),
  define('headAmp.phantomEnabled', ['headAmp'], 'boolean', false, { requirementKeys: ['05:PRE-002'] }),
  define('dca.faderDb', ['dca'], 'number', 0, { ...level, requirementKeys: ['11:DCA-005'] }),
  define('dca.muted', ['dca'], 'boolean', false, { requirementKeys: ['11:DCAM-001'] }),
  define('muteGroup.active', ['muteGroup'], 'boolean', false, { requirementKeys: ['11:MGR-001'] }),
  define('send.levelDb', ['send'], 'number', NEG_INF, { ...level, requirementKeys: ['03:SOF-006', '08:SND-007'] }),
  define('send.muted', ['send'], 'boolean', false, { requirementKeys: ['08:SND-005'] }),
  define('send.tap', ['send'], 'enum', 'pre-fader', { values: ['pre-eq', 'post-eq', 'pre-fader', 'post-fader'], requirementKeys: ['08:TAP-001', '08:TAP-002', '08:TAP-003', '08:TAP-004'] }),
]);
const byId = new Map(PARAMETERS.map((p) => [p.parameterId, p]));
export const findParameter = (id) => byId.get(id);
export const parametersFor = (type) => PARAMETERS.filter((p) => p.targetTypes.includes(type));
export const makeParameters = (type) => Object.fromEntries(parametersFor(type).map((p) => [p.parameterId, p.defaultValue]));

export function isParameterValue(definition, value) {
  if (!definition) return false;
  if (definition.valueType === 'boolean') return typeof value === 'boolean';
  if (definition.valueType === 'enum') return definition.values.includes(value);
  if (definition.valueType === 'number') {
    if (value === NEG_INF) return definition.allowsNegativeInfinity === true;
    return typeof value === 'number' && Number.isFinite(value)
      && value >= definition.range[0] && value <= definition.range[1];
  }
  return false;
}
