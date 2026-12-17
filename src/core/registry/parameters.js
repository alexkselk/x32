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
const inputOnly=['input'], eqSix=['bus','matrix','main'];
const num=(id,types,d,min,max,unit,step=1)=>define(id,types,'number',d,{range:[min,max],unit,step});
const bool=(id,types,d=false)=>define(id,types,'boolean',d);
const enumeration=(id,types,d,values)=>define(id,types,'enum',d,{values});
const bandParams=Array.from({length:6},(_,i)=>{
  const id='eq.'+(i+1)+'.',types=i<4?channelTypes:eqSix;
  // Independent band identifiers; first four exist on input channels, six on outputs.
  return [enumeration(id+'type',types,i===0?'low-shelf':i===3?'high-shelf':'peak',['low-cut','low-shelf','peak','veq','high-shelf','high-cut']),
    num(id+'frequencyHz',types,[100,400,1600,8000,3200,12000][i],20,20000,'Hz'),
    num(id+'gainDb',types,0,-15,15,'dB',.1),num(id+'q',types,1,.1,10,'',.1)];
}).flat();
const level = { range: [-90, 10], unit: 'dB', scale: 'fader', allowsNegativeInfinity: true };
export const PARAMETERS = Object.freeze([
  bool('channel.stereoLinked',['input','aux','fxReturn','bus','matrix']),
  define('channel.faderDb', channelTypes, 'number', NEG_INF, { ...level, requirementKeys: ['03:FDR-005', '08:MAIN-005'] }),
  define('channel.muted', channelTypes, 'boolean', false, { requirementKeys: ['03:CHS-001'] }),
  define('channel.mainAssign', ['input', 'aux', 'fxReturn', 'bus'], 'boolean', false, { requirementKeys: ['08:MAIN-001'] }),
  bool('channel.monoAssign',['input','aux','fxReturn','bus']),
  define('channel.monoLevelDb',['input','aux','fxReturn','bus'],'number',0,{...level}),
  bool('channel.matrixPolarityInverted',['matrix']),
  define('channel.pan', ['input', 'aux', 'fxReturn', 'bus'], 'number', 0, { range: [-1, 1], requirementKeys: ['08:MAIN-003'] }),
  define('channel.trimDb', ['input'], 'number', 0, { range: [-12, 12], unit: 'dB', requirementKeys: ['05:GAIN-002', '14:AC-EXT-012'] }),
  define('channel.polarityInverted', ['input'], 'boolean', false, { requirementKeys: ['05:PRE-003'] }),
  define('headAmp.gainDb', ['headAmp'], 'number', 0, { range: [-12, 60], unit: 'dB', requirementKeys: ['05:GAIN-001'] }),
  define('headAmp.phantomEnabled', ['headAmp'], 'boolean', false, { requirementKeys: ['05:PRE-002'] }),
  bool('channel.hpfEnabled',inputOnly),
  num('channel.hpfHz',inputOnly,80,20,400,'Hz'),
  bool('eq.enabled',channelTypes),
  ...bandParams,
  bool('gate.enabled',inputOnly),
  enumeration('gate.mode',inputOnly,'gate',['gate','ducker','exp2','exp3','exp4']),
  num('gate.thresholdDb',inputOnly,-45,-80,0,'dB',.1),
  num('gate.rangeDb',inputOnly,40,0,80,'dB',.1),
  num('gate.attackMs',inputOnly,5,.1,120,'ms',.1),
  num('gate.holdMs',inputOnly,30,0,2000,'ms'),
  num('gate.releaseMs',inputOnly,100,5,4000,'ms'),
  bool('dynamics.enabled',inputOnly),
  enumeration('dynamics.mode',inputOnly,'compressor',['compressor','expander']),
  num('dynamics.thresholdDb',inputOnly,-24,-60,0,'dB',.1),
  num('dynamics.ratio',inputOnly,4,1,20,':1',.1),
  num('dynamics.attackMs',inputOnly,10,.1,120,'ms',.1),
  num('dynamics.holdMs',inputOnly,0,0,2000,'ms'),
  num('dynamics.releaseMs',inputOnly,100,5,4000,'ms'),
  enumeration('dynamics.detector',inputOnly,'peak',['peak','rms']),
  enumeration('dynamics.envelope',inputOnly,'log',['log','linear']),
  num('dynamics.makeupDb',inputOnly,0,-12,24,'dB',.1),
  num('dynamics.mix',inputOnly,100,0,100,'%',1),
  num('dynamics.kneeDb',inputOnly,0,0,12,'dB',3),
  enumeration('dynamics.position',inputOnly,'post-eq',['pre-eq','post-eq']),
  define('dca.faderDb', ['dca'], 'number', 0, { ...level, requirementKeys: ['11:DCA-005'] }),
  define('dca.muted', ['dca'], 'boolean', false, { requirementKeys: ['11:DCAM-001'] }),
  define('muteGroup.active', ['muteGroup'], 'boolean', false, { requirementKeys: ['11:MGR-001'] }),
  define('send.levelDb', ['send','matrixSend'], 'number', NEG_INF, { ...level, requirementKeys: ['03:SOF-006', '08:SND-007'] }),
  num('send.pan',['send','matrixSend'],0,-1,1,'',.01),
  define('send.muted', ['send','matrixSend'], 'boolean', false, { requirementKeys: ['08:SND-005'] }),
  bool('send.subgroupAssigned',['send']),
  enumeration('fx.algorithm',['fx'],'off',['off','hall','stereo-delay']),
  bool('fx.lrLinked',['fx']),
  bool('fx.muteL',['fx']),
  bool('fx.muteR',['fx']),
  num('fx.preDelayMs',['fx'],20,0,200,'ms'),
  num('fx.decaySec',['fx'],2.4,.2,8,'s',.1),
  num('fx.size',['fx'],100,50,150,'%',1),
  num('fx.dampHz',['fx'],6500,500,16000,'Hz',100),
  num('fx.timeL',['fx'],375,10,3000,'ms'),
  num('fx.timeR',['fx'],500,10,3000,'ms'),
  num('fx.feedbackL',['fx'],30,0,85,'%',1),
  num('fx.feedbackR',['fx'],30,0,85,'%',1),
  num('fx.highCutHz',['fx'],6000,500,16000,'Hz',100),
  enumeration('matrixSend.tap',['matrixSend'],'post-fader',['pre-fader','post-fader']),
  define('send.tap', ['send'], 'enum', 'pre-fader', { values: ['pre-eq', 'post-eq', 'pre-fader', 'post-fader', 'subgroup'], requirementKeys: ['08:TAP-001', '08:TAP-002', '08:TAP-003', '08:TAP-004'] }),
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
