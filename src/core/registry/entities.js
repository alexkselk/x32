import { PROFILE } from './profile.js';

export const pad = (number) => String(number).padStart(2, '0');
const sequence = (count, create) => Array.from({ length: count }, (_, i) => create(i + 1));
const freezeList = (items) => Object.freeze(items.map(Object.freeze));
const numbered = (prefix, type, count, label) =>
  sequence(count, (i) => ({ id: `${prefix}:${pad(i)}`, type, label: `${label} ${i}`, signalChannels: 1 }));

export const CHANNELS = freezeList([
  ...numbered('in', 'input', PROFILE.counts.input, 'CH'),
  ...numbered('aux', 'aux', PROFILE.counts.aux, 'Aux'),
  ...sequence(4, (i) => ['L', 'R'].map((side) => ({
    id: `fxret:${pad(i)}:${side}`, type: 'fxReturn', label: `FX ${i} ${side}`, signalChannels: 1,
  }))).flat(),
  ...numbered('bus', 'bus', PROFILE.counts.bus, 'Bus'),
  ...numbered('matrix', 'matrix', PROFILE.counts.matrix, 'Matrix'),
  { id: 'main:LR', type: 'main', label: 'Main LR', signalChannels: 2 },
  { id: 'main:C', type: 'main', label: 'Main C', signalChannels: 1 },
]);
export const SOURCE_TYPES = Object.freeze(['input', 'aux', 'fxReturn']);
export const SOURCES = Object.freeze(CHANNELS.filter((channel) => SOURCE_TYPES.includes(channel.type)));
export const BUSES = Object.freeze(CHANNELS.filter((channel) => channel.type === 'bus'));
export const MATRICES = Object.freeze(CHANNELS.filter(c=>c.type==='matrix'));
export const MATRIX_SOURCES = Object.freeze(CHANNELS.filter(c=>['bus','main'].includes(c.type)));
const controlGroup = (prefix, type, count) => freezeList(sequence(count, (i) => ({
  id: `${prefix}:${pad(i)}`, type, label: `${prefix.toUpperCase()} ${i}`,
})));
export const DCA_GROUPS = controlGroup('dca', 'dca', PROFILE.counts.dca);
export const MUTE_GROUPS = controlGroup('mute', 'muteGroup', PROFILE.counts.muteGroup);
export const FX_SLOTS = freezeList(sequence(PROFILE.counts.fx, (i) => ({
  id: `fx:${pad(i)}`, type: 'fx', label: `FX ${i}`, signalChannels: 2,
})));

const ports = (name, count, direction, { signalChannels = 1, hasLocalHeadAmp = false } = {}) =>
  sequence(count, (i) => ({
    id: `port:${name}:${pad(i)}`, family: name, direction, signalChannels, hasLocalHeadAmp,
  }));
export const PORTS = freezeList([
  ...ports('local-in', 32, 'input', { hasLocalHeadAmp: true }),
  ...ports('aux-in', 6, 'input'),
  ...ports('usb-playback', 2, 'input'),
  ...ports('talkback', 2, 'input'),
  ...ports('aes50-a-in', 48, 'input'), ...ports('aes50-a-out', 48, 'output'),
  ...ports('aes50-b-in', 48, 'input'), ...ports('aes50-b-out', 48, 'output'),
  ...ports('card-in', 32, 'input'), ...ports('card-out', 32, 'output'),
  ...ports('xlr-out', 16, 'output'), ...ports('aux-out', 6, 'output'),
  ...ports('p16-out', 16, 'output'), ...ports('aes-ebu-out', 2, 'output'),
  ...ports('monitor-out', 1, 'output', { signalChannels: 2 }),
  ...ports('phones', 2, 'output', { signalChannels: 2 }),
]);
export const LOCAL_HEAD_AMPS = freezeList(PORTS.filter((p) => p.hasLocalHeadAmp).map((port) => ({
  id: port.id, type: 'headAmp',
})));
export const MIX_SENDS = freezeList(SOURCES.flatMap(source=>BUSES.map(bus=>({
  id:`send:${source.id}>${bus.id}`,type:'send',sourceId:source.id,destinationId:bus.id,
}))));
export const MATRIX_SENDS = freezeList(MATRIX_SOURCES.flatMap(source=>MATRICES.map(matrix=>({
  id:`send:${source.id}>${matrix.id}`,type:'matrixSend',sourceId:source.id,destinationId:matrix.id,
}))));
export const SENDS = Object.freeze([...MIX_SENDS,...MATRIX_SENDS]);
export const ANALOG_OUT_IDS = Object.freeze(sequence(16, (i) => `out:${pad(i)}`));

export const BANKS = Object.freeze({
  left: Object.freeze(['inputs-1-16', 'inputs-17-32', 'aux-usb-fx', 'bus-masters']),
  right: Object.freeze(['dca', 'buses-1-8', 'buses-9-16', 'matrix-main-c']),
});
