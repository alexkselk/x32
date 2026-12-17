import { applyRoute, findRoutingCycle, effectiveSendDb } from '../routing/model.js';
import { BANKS } from '../registry/entities.js';
import { isParameterValue, findParameter } from '../registry/parameters.js';
import { deserializeState } from '../state/serialization.js';
import { deriveSofMode, getControlBinding, resolveTarget, selectParameter } from '../selectors/bindings.js';

export const MAX_SNAPSHOT_CHARS = 4 * 1024 * 1024;
const ACTORS = new Set(['user', 'training', 'device', 'midi', 'system', 'replay']);
const RULES = Object.freeze({
  'routing.commit': { required: ['routeKind','targetId','value','expectedRevision'] },
  'destination.configureSends': { required: ['targetId','value','expectedRevision'] },
  'parameter.set': { required: ['targetId', 'parameterId', 'value'] },
  'control.set': { required: ['controlId', 'targetId', 'parameterId', 'value', 'expectedRevision'] },
  'channel.select': { required: ['targetId'] },
  'bank.select': { required: ['side', 'layer'] },
  'sof.set': { required: ['active'], optional: ['indicatorMode'] },
  'project.restore': { required: ['json'] },
});
const plain = (value) => value !== null && typeof value === 'object'
  && Object.getPrototypeOf(value) === Object.prototype;
const fail = (code, message, issues) => ({ ok: false, error: issues ? { code, message, issues } : { code, message } });
const applied = (next, changedPaths) => ({ ok: true, next, changedPaths });
const same = (state) => applied(state, []);

export function validateCommand(command, state) {
  if (!plain(command)) return fail('INVALID_COMMAND', 'Command must be a plain object');
  if (typeof command.type !== 'string' || !Object.hasOwn(RULES, command.type))
    return fail('UNKNOWN_COMMAND', 'Unsupported command type');
  if (!ACTORS.has(command.actor)) return fail('INVALID_ACTOR', 'Unsupported or missing command actor');
  const rule = RULES[command.type];
  const allowed = new Set(['type', 'actor', 'expectedRevision', ...rule.required, ...(rule.optional ?? [])]);
  for (const field of Object.keys(command))
    if (!allowed.has(field)) return fail('UNKNOWN_FIELD', 'Unexpected command field');
  for (const field of ['type', 'actor', ...rule.required])
    if (!Object.hasOwn(command, field)) return fail('MISSING_FIELD', `Missing ${field}`);
  if (Object.hasOwn(command, 'expectedRevision')) {
    if (!Number.isSafeInteger(command.expectedRevision) || command.expectedRevision < 0)
      return fail('INVALID_REVISION', 'Expected revision must be a nonnegative safe integer');
    if (command.expectedRevision !== state.revision)
      return fail('STALE_REVISION', 'State changed; resolve control binding again');
  }
  return { ok: true };
}

const sameJson = (a, b) => {
  if (a === b) return true;
  if (a === null || b === null || typeof a !== 'object' || typeof b !== 'object'
      || Array.isArray(a) !== Array.isArray(b)) return false;
  const keys = Object.keys(a);
  return keys.length === Object.keys(b).length && keys.every((key) => Object.hasOwn(b, key) && sameJson(a[key], b[key]));
};

function updateParameter(state, command) {
  const target = resolveTarget(state, command.targetId);
  if (!target) return fail('UNKNOWN_TARGET', 'Unknown parameter target');
  const binding = selectParameter(state, command.targetId, command.parameterId);
  if (!binding) return fail('UNAVAILABLE_PARAMETER', 'Parameter unavailable for target');
  if (!isParameterValue(binding.definition, command.value)) return fail('INVALID_VALUE', 'Value outside parameter definition');
  if (binding.value === command.value) return same(state);
  // Copy only the affected branches; the immutable old snapshot remains valid.
  const collection = target.collection;
  const entity = { ...target.entity, parameters: { ...target.entity.parameters, [command.parameterId]: command.value } };
  const paths=[['console', collection, command.targetId, 'parameters', command.parameterId]];
  if(command.parameterId==='send.tap'&&(command.value==='subgroup'||binding.value==='subgroup')){
    entity.parameters['send.subgroupAssigned']=command.value==='subgroup'&&effectiveSendDb(target.entity)!=='-inf';
    paths.push(['console', collection, command.targetId,'parameters','send.subgroupAssigned']);
  }
  const console = { ...state.console, [collection]: { ...state.console[collection], [command.targetId]: entity } };
  const next={...state,console};
  if (['send.levelDb','send.tap','send.subgroupAssigned','fx.algorithm'].includes(command.parameterId)) {
    const cycle=findRoutingCycle(next);
    if(cycle)return fail('ROUTING_CYCLE',cycle.join(' → '));
  }
  return applied(next, paths);
}

// The whole destination configuration is one revision: no partially converted
// bus is audible, and no existing level/mute/fader is overwritten.
function configureDestination(state,command){
  const ch=state.console.channels[command.targetId];
  if(!ch||!['bus','matrix'].includes(ch.type))return fail('INVALID_DESTINATION','Select a Mix Bus or Matrix');
  const key=ch.type==='bus'?'send.tap':'matrixSend.tap';
  if(!isParameterValue(findParameter(key),command.value))return fail('INVALID_VALUE','Unsupported destination tap');
  const sends={...state.console.sends},paths=[];
  for(const send of Object.values(state.console.sends)){
    if(send.destinationId!==ch.id)continue;
    const p={...send.parameters,[key]:command.value};
    if(send.type==='send')p['send.subgroupAssigned']=command.value==='subgroup'&&effectiveSendDb(send)!=='-inf';
    const changed=Object.keys(p).filter(k=>p[k]!==send.parameters[k]);
    if(!changed.length)continue;
    sends[send.id]={...send,parameters:p};
    paths.push(...changed.map(k=>['console','sends',send.id,'parameters',k]));
  }
  if(!paths.length)return same(state);
  const next={...state,console:{...state.console,sends}},cycle=findRoutingCycle(next);
  return cycle?fail('ROUTING_CYCLE',cycle.join(' → ')):applied(next,paths);
}

function updateContext(state, session, changedPaths) {
  if (session.sof.active && !deriveSofMode({ ...state, session })) {
    session = { ...session, sof: { ...session.sof, active: false } };
    changedPaths = [...changedPaths, ['session', 'sof', 'active']];
  }
  return applied({ ...state, session }, changedPaths);
}

/** Pure reducer. It never mutates its input, dispatches effects, or handles time. */
export function reduceCommand(state, command) {
  const validation = validateCommand(command, state);
  if (!validation.ok) return validation;
  switch (command.type) {
    case 'routing.commit':
      return applyRoute(state,command.routeKind,command.targetId,command.value);
    case 'destination.configureSends':
      return configureDestination(state,command);
    case 'parameter.set':
      return updateParameter(state, command);
    case 'control.set': {
      const current = getControlBinding(state, command.controlId);
      if (!current) return fail('UNAVAILABLE_CONTROL', 'Control has no active parameter');
      if (current.targetId !== command.targetId || current.parameterId !== command.parameterId)
        return fail('STALE_BINDING', 'Control assignment does not match');
      return updateParameter(state, command);
    }
    case 'channel.select': {
      if (typeof command.targetId !== 'string' || !Object.hasOwn(state.console.channels, command.targetId))
        return fail('INVALID_SELECTION', 'Target is not a selectable audio channel');
      if (state.session.selectedChannelId === command.targetId) return same(state);
      return updateContext(state, { ...state.session, selectedChannelId: command.targetId }, [['session', 'selectedChannelId']]);
    }
    case 'bank.select': {
      const { side, layer } = command;
      if (!['left', 'right'].includes(side) || !BANKS[side].includes(layer)) return fail('INVALID_BANK', 'Invalid bank side or layer');
      if (state.session.banks[side] === layer) return same(state);
      return updateContext(state, { ...state.session, banks: { ...state.session.banks, [side]: layer } }, [['session', 'banks', side]]);
    }
    case 'sof.set': {
      const mode = Object.hasOwn(command, 'indicatorMode') ? command.indicatorMode : state.session.sof.indicatorMode;
      if (typeof command.active !== 'boolean' || !['blink', 'steady'].includes(mode)) return fail('INVALID_SOF', 'Invalid SOF state');
      if (command.active && !deriveSofMode(state)) return fail('SOF_UNAVAILABLE', 'Select a source or bus with a compatible bank');
      if (command.active === state.session.sof.active && mode === state.session.sof.indicatorMode) return same(state);
      return applied({ ...state, session: { ...state.session, sof: { active: command.active, indicatorMode: mode } } }, [['session', 'sof']]);
    }
    case 'project.restore': {
      if (typeof command.json !== 'string' || command.json.length > MAX_SNAPSHOT_CHARS)
        return fail('INVALID_SNAPSHOT', 'Snapshot must be JSON text within the stage-02 size limit');
      let candidate;
      try { candidate = deserializeState(command.json); }
      catch (error) {
        return fail('INVALID_SNAPSHOT', 'Snapshot rejected; live state unchanged', Array.isArray(error.issues) ? error.issues.slice(0, 10) : []);
      }
      candidate.revision = state.revision; // imported revision never replaces the live revision
      if (candidate.session.sof.active && !deriveSofMode(candidate))
        return fail('INVALID_SNAPSHOT', 'Snapshot has an incompatible SOF context');
      const changedPaths = ['console', 'session', 'management', 'manifest'].filter((key) => !sameJson(state[key], candidate[key])).map((key) => [key]);
      return changedPaths.length ? applied(candidate, changedPaths) : same(state);
    }
    default:
      return fail('UNKNOWN_COMMAND', 'Unsupported command type');
  }
}
