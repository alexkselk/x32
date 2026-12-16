import { resolveChannelSource } from '../routing/model.js';
import { CHANNELS, DCA_GROUPS, SOURCES, BUSES, MATRICES, MATRIX_SOURCES, pad } from '../registry/entities.js';
import { findParameter } from '../registry/parameters.js';

const channelIds = (type) => CHANNELS.filter((c) => c.type === type).map((c) => c.id);
const ids = (items) => items.map((item) => item.id);
const leftLayers = Object.freeze({
  'inputs-1-16': channelIds('input').slice(0, 16),
  'inputs-17-32': channelIds('input').slice(16),
  'aux-usb-fx': [...channelIds('aux'), ...channelIds('fxReturn')],
  'bus-masters': ids(BUSES),
});
const rightLayers = Object.freeze({
  dca: ids(DCA_GROUPS),
  'buses-1-8': ids(BUSES).slice(0, 8),
  'buses-9-16': ids(BUSES).slice(8),
  // Stage-02 project convention: Main C at strip 7 and strip 8 empty;
  // the exact hardware position remains unverified (spec 03).
  'matrix-main-c': [...channelIds('matrix'), 'main:C', null],
});
const sourceIds = new Set(ids(SOURCES));
const busIds = new Set(ids(BUSES));
const matrixIds=new Set(ids(MATRICES)),matrixSourceIds=new Set(ids(MATRIX_SOURCES));
const targetCollections = ['channels', 'headAmps', 'sends', 'dcaGroups', 'muteGroups', 'fx'];

export function resolveTarget(state, targetId) {
  if (typeof targetId !== 'string') return null;
  for (const collection of targetCollections) {
    if (Object.hasOwn(state.console[collection], targetId)) {
      return { collection, entity: state.console[collection][targetId] };
    }
  }
  return null;
}

export function selectParameter(state, targetId, parameterId) {
  const target = resolveTarget(state, targetId);
  const definition = findParameter(parameterId);
  if (!target || !definition || !definition.targetTypes.includes(target.entity.type)
      || !Object.hasOwn(target.entity.parameters ?? {}, parameterId)) return null;
  return { targetId, parameterId, value: target.entity.parameters[parameterId],
    definition, revision: state.revision };
}

/** A provisional, explicit SOF context policy, not hardware-verified. */
export function deriveSofMode(state) {
  const { selectedChannelId, banks } = state.session;
  if(matrixIds.has(selectedChannelId)&&banks.left==='bus-masters')return 'buses-to-matrix';
  if(matrixSourceIds.has(selectedChannelId)&&banks.right==='matrix-main-c')return 'source-to-matrices';
  if (busIds.has(selectedChannelId) && banks.left !== 'bus-masters') return 'inputs-to-bus';
  if (sourceIds.has(selectedChannelId) && ['buses-1-8', 'buses-9-16'].includes(banks.right)) return 'source-to-buses';
  return null;
}

function bind(state, controlId, targetId, parameterId) {
  const binding = selectParameter(state, targetId, parameterId);
  return binding ? { controlId, ...binding } : null;
}

export function getControlBinding(state, controlId) {
  if (typeof controlId !== 'string') return null;
  const selected = state.session.selectedChannelId;
  if (controlId === 'main') return bind(state, controlId, 'main:LR', 'channel.faderDb');
  if (controlId === 'selected:level') return bind(state, controlId, selected, 'channel.faderDb');
  if (controlId === 'selected:mute') return bind(state, controlId, selected, 'channel.muted');
  if (controlId === 'selected:main-assign') return bind(state, controlId, selected, 'channel.mainAssign');
  if (controlId === 'selected:trim') return bind(state, controlId, selected, 'channel.trimDb');
  if (controlId === 'selected:ha-gain') {
    const source = resolveChannelSource(state,selected);
    if (state.console.channels[selected]?.type !== 'input' || !source) return null;
    return bind(state, controlId, source.sourceId, 'headAmp.gainDb');
  }
  const match = /^(left|right):(\d{2})$/.exec(controlId);
  if (!match) return null;
  const [, side, number] = match;
  const index = Number(number) - 1;
  const layer = state.session.banks[side];
  const targetId = (side === 'left' ? leftLayers[layer] : rightLayers[layer])?.[index];
  if (!targetId) return null;
  const mode = state.session.sof.active ? deriveSofMode(state) : null;
  if (mode === 'inputs-to-bus' && side === 'left' && sourceIds.has(targetId))
    return bind(state, controlId, `send:${targetId}>${selected}`, 'send.levelDb');
  if (mode === 'source-to-buses' && side === 'right' && busIds.has(targetId))
    return bind(state, controlId, `send:${selected}>${targetId}`, 'send.levelDb');
  if(mode==='buses-to-matrix'&&side==='left'&&busIds.has(targetId))
    return bind(state,controlId,`send:${targetId}>${selected}`,'send.levelDb');
  if(mode==='source-to-matrices'&&side==='right'&&matrixIds.has(targetId))
    return bind(state,controlId,`send:${selected}>${targetId}`,'send.levelDb');
  const parameterId = state.console.channels[targetId] ? 'channel.faderDb' : 'dca.faderDb';
  return bind(state, controlId, targetId, parameterId);
}

export function getBankBindings(state, side) {
  if (!['left', 'right'].includes(side)) throw new TypeError('Invalid bank side');
  return Array.from({ length: side === 'left' ? 16 : 8 },
    (_, i) => getControlBinding(state, `${side}:${pad(i + 1)}`));
}

/** Project mute-reason model; not a claim about hardware tap behavior. */
export function selectEffectiveMute(state, channelId) {
  const channel = state.console.channels[channelId];
  if (!channel || !Object.hasOwn(state.console.channels, channelId)) return null;
  const reasons = [];
  if (channel.parameters['channel.muted']) reasons.push('local');
  for (const group of Object.values(state.console.muteGroups))
    if (group.parameters['muteGroup.active'] && group.memberIds.includes(channelId)) reasons.push(group.id);
  for (const group of Object.values(state.console.dcaGroups))
    if (group.parameters['dca.muted'] && group.memberIds.includes(channelId)) reasons.push(group.id);
  return { muted: reasons.length > 0, reasons };
}
