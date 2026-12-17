import { applyRoute, findRoutingCycle, effectiveSendDb } from '../routing/model.js';
import { stereoPair, stereoSide, linkedPair, linkedPartner, linkedSendIds, isLinkedChannelParameter, FX_LINKED_FIELDS, parameterPatch } from '../routing/stereo.js';
import { BANKS } from '../registry/entities.js';
import { isParameterValue, findParameter } from '../registry/parameters.js';
import { deserializeState } from '../state/serialization.js';
import { deriveSofMode, getControlBinding, resolveTarget, selectParameter } from '../selectors/bindings.js';

export const MAX_SNAPSHOT_CHARS = 4 * 1024 * 1024;
const ACTORS = new Set(['user', 'training', 'device', 'midi', 'system', 'replay']);
const RULES = Object.freeze({
  'routing.commit': { required: ['routeKind','targetId','value','expectedRevision'] },
  'destination.configureSends': { required: ['targetId','value','expectedRevision'] },
  'eq.band.set': { required: ['targetId','band','frequencyHz','expectedRevision'], optional: ['gainDb'] },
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

function finishPatch(state,patch,cycleCheck=false){
  const paths=patch.paths();
  if(!paths.length)return same(state);
  if(cycleCheck){
    const cycle=findRoutingCycle(patch.next);
    if(cycle)return fail('ROUTING_CYCLE',cycle.join(' → '));
  }
  return applied(patch.next,paths);
}

// Selected member is the template. Independent input gains, polarity and
// patching are intentionally excluded; no cross-connection of audio sources.
function setChannelLink(state,id,value){
  const pair=stereoPair(id);
  if(!pair)return fail('UNAVAILABLE_PARAMETER','No adjacent stereo pair');
  const partner=pair.find(x=>x!==id),patch=parameterPatch(state);
  for(const member of pair)patch.set('channels',member,'channel.stereoLinked',value);
  if(value){
    const p=state.console.channels[id].parameters;
    for(const key of Object.keys(p).filter(isLinkedChannelParameter))patch.set('channels',partner,key,p[key]);
    for(const member of pair)patch.set('channels',member,'channel.pan',0); // balance
    // Copy incoming AND outgoing send groups where they exist (a bus is both).
    // Snapshot originals before editing, because one operation can touch 4 sends.
    for(const send of Object.values(state.console.sends)){
      if(send.sourceId!==id&&send.destinationId!==id)continue;
      const targets=linkedSendIds(patch.next,send);
      for(const targetId of targets)for(const [key,v] of Object.entries(send.parameters))patch.set('sends',targetId,key,v);
    }
  }else{
    // At unlink preserve discrete left/right placement, then PAN is independent.
    for(const member of pair)patch.set('channels',member,'channel.pan',stereoSide(member)==='L'?-1:1);
  }
  return finishPatch(state,patch,true);
}

function updateParameter(state, command) {
  const target = resolveTarget(state, command.targetId);
  if (!target) return fail('UNKNOWN_TARGET', 'Unknown parameter target');
  const {targetId,parameterId,value}=command;
  const binding = selectParameter(state,targetId,parameterId);
  if (!binding) return fail('UNAVAILABLE_PARAMETER', 'Parameter unavailable for target');
  if (!isParameterValue(binding.definition,value)) return fail('INVALID_VALUE', 'Value outside parameter definition');
  if (binding.value===value) return same(state);
  if(parameterId==='channel.stereoLinked')return setChannelLink(state,targetId,value);
  const collection=target.collection,patch=parameterPatch(state);
  const set=(id,key,v)=>patch.set(collection,id,key,v);
  if(collection==='sends'){
    const ids=linkedSendIds(state,target.entity);
    const changeMembership=parameterId==='send.tap'&&(value==='subgroup'||binding.value==='subgroup');
    const member=changeMembership&&value==='subgroup'&&effectiveSendDb(target.entity)!=='-inf';
    for(const id of ids){
      set(id,parameterId,value);
      if(changeMembership)set(id,'send.subgroupAssigned',member);
    }
  }else{
    set(targetId,parameterId,value);
    if(collection==='channels'&&isLinkedChannelParameter(parameterId)){
      const partner=linkedPartner(state,targetId);
      if(partner)set(partner,parameterId,value);
    }
    if(collection==='fx'){
      const p=target.entity.parameters;
      if(parameterId==='fx.lrLinked'&&value)
        for(const field of FX_LINKED_FIELDS)set(targetId,'fx.'+field+'R',p['fx.'+field+'L']);
      else if(p['fx.lrLinked']){
        for(const field of FX_LINKED_FIELDS)for(const side of ['L','R'])
          if(parameterId==='fx.'+field+side)set(targetId,'fx.'+field+(side==='L'?'R':'L'),value);
      }
    }
  }
  return finishPatch(state,patch,['send.levelDb','send.tap','send.subgroupAssigned','fx.algorithm'].includes(parameterId));
}

// One graph gesture updates both coordinates and the linked partner atomically.
function updateEqBand(state,command){
  const {targetId,band,frequencyHz}=command;
  if(!Number.isInteger(band)||band<1||band>6)return fail('INVALID_VALUE','Invalid EQ band');
  const prefix='eq.'+band+'.',ch=state.console.channels[targetId],kind=ch?.parameters[prefix+'type'];
  if(!kind)return fail('UNAVAILABLE_PARAMETER','EQ band unavailable');
  const values={[prefix+'frequencyHz']:frequencyHz};
  if(Object.hasOwn(command,'gainDb')){
    if(['low-cut','high-cut'].includes(kind))return fail('UNAVAILABLE_PARAMETER','Cut filter has no gain');
    values[prefix+'gainDb']=command.gainDb;
  }
  for(const [id,v] of Object.entries(values))if(!isParameterValue(findParameter(id),v))return fail('INVALID_VALUE','Value outside parameter definition');
  const patch=parameterPatch(state);
  for(const id of linkedPair(state,targetId)??[targetId])for(const [key,v] of Object.entries(values))patch.set('channels',id,key,v);
  return finishPatch(state,patch);
}

// A linked destination pair is configured atomically as one stereo bus.
function configureDestination(state,command){
  const ch=state.console.channels[command.targetId];
  if(!ch||!['bus','matrix'].includes(ch.type))return fail('INVALID_DESTINATION','Select a Mix Bus or Matrix');
  const key=ch.type==='bus'?'send.tap':'matrixSend.tap';
  if(!isParameterValue(findParameter(key),command.value))return fail('INVALID_VALUE','Unsupported destination tap');
  const patch=parameterPatch(state),destinations=linkedPair(state,ch.id)??[ch.id];
  for(const send of Object.values(state.console.sends)){
    if(!destinations.includes(send.destinationId))continue;
    patch.set('sends',send.id,key,command.value);
    if(send.type==='send')patch.set('sends',send.id,'send.subgroupAssigned',command.value==='subgroup'&&effectiveSendDb(send)!=='-inf');
  }
  return finishPatch(state,patch,true);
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
    case 'eq.band.set':
      return updateEqBand(state,command);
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
