import { createInitialState } from './initialState.js';
import { CHANNELS, SOURCE_TYPES, BANKS } from '../registry/entities.js';
import { findParameter, isParameterValue } from '../registry/parameters.js';

const isRecord = (value) => value !== null && typeof value === 'object'
  && !Array.isArray(value) && Object.getPrototypeOf(value) === Object.prototype;
const own = (value, key) => isRecord(value) && Object.hasOwn(value, key);
const channels = new Map(CHANNELS.map((c) => [c.id, c]));
const memberArray = (value, allowed) => Array.isArray(value)
  && Array.from(value).every((id) => typeof id === 'string' && allowed.has(id))
  && new Set(value).size === value.length;
const allChannels = new Set(channels.keys());
const dcaEligible = new Set(CHANNELS.filter((c) => [...SOURCE_TYPES, 'bus'].includes(c.type)).map((c) => c.id));

/**
 * Stage-01 schema is intentionally exact: reject unknown fields rather than
 * silently drop settings from a future profile. Validation never mutates input.
 * This is a development schema, NOT a native X32 scene parser.
 */
export function validateState(state) {
  const errors = [];
  const fail = (path, message) => errors.push({ path, message });
  const expected = createInitialState();
  const validInput = (sourceId, component) => {
    const port = expected.console.ports[sourceId];
    return own(expected.console.ports, sourceId) && port.direction === 'input'
      && port.family !== 'talkback' && component === 'mono';
  };
  const validOutput = (sourceId, component) => {
    const channel = channels.get(sourceId);
    return channel && ['bus', 'matrix', 'main'].includes(channel.type)
      && (channel.signalChannels === 2 ? ['L', 'R'].includes(component) : component === 'mono');
  };
  function inspect(value, template, path) {
    const key = path.at(-1), parent = path.at(-2), label = path.join('.') || '$';
    if (parent === 'parameters') {
      if (!isParameterValue(findParameter(key), value)) fail(label, 'invalid parameter value');
      return;
    }
    if (label === 'revision') {
      if (!Number.isSafeInteger(value) || value < 0) fail(label, 'expected nonnegative safe integer');
      return;
    }
    if (label === 'session.selectedChannelId') {
      if (!allChannels.has(value)) fail(label, 'not a selectable logical channel');
      return;
    }
    if (label === 'session.banks.left' || label === 'session.banks.right') {
      if (!BANKS[key].includes(value)) fail(label, 'invalid bank layer');
      return;
    }
    if (label === 'session.sof.active') {
      if (typeof value !== 'boolean') fail(label, 'expected boolean');
      return;
    }
    if (label === 'session.sof.indicatorMode') {
      if (!['blink', 'steady'].includes(value)) fail(label, 'invalid indicator mode');
      return;
    }
    if (key === 'memberIds') {
      const eligible = path[1] === 'dcaGroups' ? dcaEligible : allChannels;
      if (!memberArray(value, eligible)) fail(label, 'invalid or duplicate member ID');
      return;
    }
    if (label === 'console.solo.activeChannelIds') {
      if (!memberArray(value, new Set([...allChannels, ...Object.keys(expected.console.dcaGroups)])))
        fail(label, 'invalid or duplicate solo target');
      return;
    }
    if (parent === 'inputSources') {
      if (!isRecord(value) || Object.keys(value).length !== 2 || !own(value, 'sourceId') || !own(value, 'component')) {
        fail(label, 'expected sourceId and component'); return;
      }
      const target = channels.get(key);
      if (target.type === 'fxReturn') {
        if (value.sourceId !== template.sourceId || value.component !== template.component) fail(label, 'FX return wiring fixed in stage 01');
      } else if (typeof value.sourceId !== 'string' || !validInput(value.sourceId, value.component)) {
        fail(label, 'invalid input port/component');
      }
      return;
    }
    if (parent === 'outputAssignments') {
      if (!isRecord(value) || Object.keys(value).length !== 2 || !own(value, 'sourceId') || !own(value, 'component')
        || !validOutput(value.sourceId, value.component)) fail(label, 'invalid output assignment');
      return;
    }
    if (parent === 'xlrPatch') {
      if (typeof value !== 'string' || !own(expected.console.routing.outputAssignments, value)) fail(label, 'unknown analog output assignment');
      return;
    }

    if (Array.isArray(template)) {
      if (!Array.isArray(value) || value.length !== template.length) fail(label, 'unsupported array content in stage 01');
      return;
    }
    if (isRecord(template)) {
      if (!isRecord(value)) { fail(label, 'expected plain JSON object'); return; }
      for (const k of Object.keys(value)) if (!own(template, k)) fail([...path, k].join('.'), 'unknown field');
      for (const [k, child] of Object.entries(template)) {
        if (!own(value, k)) fail([...path, k].join('.'), 'missing field');
        else inspect(value[k], child, [...path, k]);
      }
      return;
    }
    if (value !== template) fail(label, 'invalid or unsupported value');
  }
  inspect(state, expected, []);
  return { ok: errors.length === 0, errors };
}
