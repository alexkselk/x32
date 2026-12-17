import { validChannelSource, validAssignment, INPUT_BLOCKS, AUX_REMAP, DIGITAL_BLOCKS, findRoutingCycle, validFxInputRoute, FX_RETURN_IDS } from '../routing/model.js';
import { STEREO_PAIRS, isLinkedChannelParameter, linkedSendIds, FX_LINKED_FIELDS } from '../routing/stereo.js';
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
 * Project schema is intentionally exact: reject unknown fields rather than
 * silently drop settings from a future profile. Validation never mutates input.
 * This is a development schema, NOT a native X32 scene parser.
 */
export function validateState(state) {
  const errors = [];
  const fail = (path, message) => errors.push({ path, message });
  const expected = createInitialState();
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
    if (parent === 'fxInputRoutes') {
      if (!validFxInputRoute(value)) fail(label,'FX input must be two Mix Bus sources or Off');
      return;
    }
    if (parent === 'inputSources') {
      if (!validChannelSource(key,value)) fail(label,'invalid input source/component');
      return;
    }
    if (['outputAssignments','auxAssignments','p16Assignments'].includes(parent)) {
      if (!validAssignment(value,parent==='outputAssignments')) fail(label,'invalid output assignment');
      return;
    }
    if (parent==='inputBlocks') {
      if (!INPUT_BLOCKS.includes(value)) fail(label,'invalid input block');return;
    }
    if (label==='console.routing.auxRemap') {
      if (!AUX_REMAP.includes(value)) fail(label,'invalid aux remap');return;
    }
    if (path[1]==='routing' && path[2]==='digitalBlocks' && path.length===5) {
      if (!DIGITAL_BLOCKS.includes(value)) fail(label,'invalid digital block');return;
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
  if (!errors.length) {
    for(const [left,right] of STEREO_PAIRS){
      const l=state.console.channels[left].parameters,r=state.console.channels[right].parameters;
      if(l['channel.stereoLinked']!==r['channel.stereoLinked'])fail('console.channels.'+right+'.parameters.channel.stereoLinked','inconsistent stereo pair');
      if(l['channel.stereoLinked']&&r['channel.stereoLinked']){
        for(const key of Object.keys(l).filter(isLinkedChannelParameter))
          if(l[key]!==r[key])fail('console.channels.'+right+'.parameters.'+key,'linked parameter mismatch');
      }
    }
    const seen=new Set();
    for(const send of Object.values(state.console.sends)){
      if(seen.has(send.id))continue;
      const group=linkedSendIds(state,send);
      for(const id of group){
        seen.add(id);
        const p=state.console.sends[id].parameters;
        for(const key of Object.keys(p))if(p[key]!==send.parameters[key])fail('console.sends.'+id+'.parameters.'+key,'linked send mismatch');
      }
    }
    for(const fx of Object.values(state.console.fx)){
      const p=fx.parameters;
      if(p?.['fx.lrLinked'])for(const field of FX_LINKED_FIELDS)
        if(p['fx.'+field+'L']!==p['fx.'+field+'R'])fail('console.fx.'+fx.id+'.parameters.fx.'+field+'R','FX L/R link mismatch');
    }
    const wetSources=new Set();
    for(const id of FX_RETURN_IDS){
      const a=state.console.routing.inputSources[id];
      if(a.sourceId==='off')continue;
      const key=a.sourceId+':'+a.component;
      if(wetSources.has(key))fail('console.routing.inputSources.'+id,'FX output already assigned');
      wetSources.add(key);
    }
    const cycle=findRoutingCycle(state);
    if(cycle)fail('console.routing', 'routing cycle: '+cycle.join(' → '));
  }
  return { ok: errors.length === 0, errors };
}
