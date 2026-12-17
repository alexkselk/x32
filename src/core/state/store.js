import { createInitialState } from './initialState.js';
import { validateState } from './validateState.js';
import { deriveSofMode } from '../selectors/bindings.js';
import { reduceCommand } from '../commands/commandRules.js';

const ACTOR_NAMES = new Set(['user', 'training', 'device', 'midi', 'system', 'replay']);
const deepFreeze = (value) => {
  if (value !== null && typeof value === 'object' && !Object.isFrozen(value)) {
    for (const child of Object.values(value)) deepFreeze(child);
    Object.freeze(value);
  }
  return value;
};
const auditFields = ['type', 'actor', 'routeKind', 'targetId', 'parameterId', 'value', 'controlId', 'expectedRevision', 'band', 'frequencyHz', 'gainDb', 'side', 'layer', 'active', 'indicatorMode'];
function summarize(command) {
  // Never retain raw project JSON or arbitrary objects in the event log.
  const out = {};
  if (command === null || typeof command !== 'object') return out;
  for (const field of auditFields) {
    if (!Object.hasOwn(command, field)) continue;
    const value = command[field];
    if (typeof value === 'string') out[field] = value.slice(0, 256);
    else if (typeof value === 'boolean' || (typeof value === 'number' && Number.isFinite(value))) out[field] = value;
  }
  if (out.type==='routing.commit' && command.value && typeof command.value==='object') {
    const route={};
    for (const k of ['sourceId','component','tap','delayMs','delayEnabled','L','R']) {
      if(!Object.hasOwn(command.value,k))continue;
      const v=command.value[k];
      if(typeof v==='string')route[k]=v.slice(0,128);
      else if(typeof v==='boolean'||(typeof v==='number'&&Number.isFinite(v)))route[k]=v;
    }
    out.routeValue=route;
  }
  if (out.type === 'project.restore' && typeof command.json === 'string') out.snapshotLength = command.json.length;
  return out;
}
function makeError(code, message) { return { code, message }; }

/**
 * Owns immutable snapshots. Reducer is synchronous; subscribers observe the
 * committed revision. Clock and subscriber-error sink are injectable effects.
 */
export function createConsoleStore({ initialState = createInitialState(), now = Date.now, maxEvents = 1000, onSubscriberError = () => {} } = {}) {
  if (!Number.isSafeInteger(maxEvents) || maxEvents < 1 || typeof now !== 'function' || typeof onSubscriberError !== 'function')
    throw new TypeError('Invalid store configuration');
  const detached = structuredClone(initialState);
  const checked = validateState(detached);
  if (!checked.ok || (detached.session.sof.active && !deriveSofMode(detached)))
    throw new TypeError('Invalid initial state');
  let state = deepFreeze(detached);
  let sequence = 0;
  let dispatching = false;
  const events = [];
  const subscribers = new Set();

  function append(command, result, previousRevision, status) {
    const commandSummary = summarize(command);
    let timestamp = null;
    try {
      const candidate = now();
      if (typeof candidate === 'number' && Number.isFinite(candidate)) timestamp = candidate;
    } catch { /* Clock failure does not alter a committed state. */ }
    const event = deepFreeze({
      eventId: `event:${++sequence}`,
      actor: ACTOR_NAMES.has(commandSummary.actor) ? commandSummary.actor : 'unknown',
      command: commandSummary, status, previousRevision, revision: state.revision,
      changedPaths: result.changedPaths ?? [], errorCode: result.error?.code ?? null, timestamp,
    });
    events.push(event);
    if (events.length > maxEvents) events.splice(0, events.length - maxEvents);
    return event;
  }
  function dispatch(command) {
    const previousRevision = state.revision;
    if (dispatching) {
      const error = makeError('REENTRANT_DISPATCH', 'Dispatch during notification is not allowed');
      const event = append(command, { error }, previousRevision, 'rejected');
      return deepFreeze({ ok: false, status: 'rejected', revision: state.revision, eventId: event.eventId, error });
    }
    dispatching = true;
    try {
      let result = reduceCommand(state, command);
      if (result.ok && result.changedPaths.length && state.revision === Number.MAX_SAFE_INTEGER)
        result = { ok: false, error: makeError('REVISION_EXHAUSTED', 'Revision limit reached') };
      const status = !result.ok ? 'rejected' : result.changedPaths.length ? 'accepted' : 'noop';
      if (status === 'accepted') state = deepFreeze({ ...result.next, revision: previousRevision + 1 });
      const event = append(command, result, previousRevision, status);
      const response = deepFreeze({ ok: result.ok, status, revision: state.revision, eventId: event.eventId,
        ...(result.ok ? {} : { error: result.error }) });
      for (const listener of [...subscribers]) {
        try { listener(state, event); }
        catch (error) { try { onSubscriberError(error); } catch { /* Isolate observers. */ } }
      }
      return response;
    } finally { dispatching = false; }
  }
  return Object.freeze({
    getState: () => state,
    getEvents: () => Object.freeze([...events]),
    dispatch,
    subscribe(listener) {
      if (typeof listener !== 'function') throw new TypeError('Expected subscriber function');
      subscribers.add(listener);
      return () => subscribers.delete(listener);
    },
  });
}
