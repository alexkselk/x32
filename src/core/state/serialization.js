import { initialRouting, assignment, inputPorts } from '../routing/model.js';
import { validateState } from './validateState.js';

export class SnapshotError extends Error {
  constructor(message, issues = []) {
    super(message);
    this.name = 'SnapshotError';
    this.issues = issues;
  }
}
function requireValid(value) {
  const result = validateState(value);
  if (!result.ok) throw new SnapshotError('Invalid project snapshot', result.errors);
  return value;
}
export function serializeState(state) {
  requireValid(state);
  return JSON.stringify(state, null, 2);
}
export function deserializeState(json) {
  if (typeof json !== 'string') throw new SnapshotError('Expected JSON text');
  let value;
  try { value = JSON.parse(json); }
  catch { throw new SnapshotError('Malformed JSON'); }
  if(value?.schemaVersion===1) value=migrateV1(value);
  return requireValid(value);
}

function migrateV1(value){
  const old=value.console?.routing, fresh=initialRouting();
  const invalid=()=>{throw new SnapshotError('Invalid schema-1 routing');};
  const exact=(obj,keys)=>obj&&Object.getPrototypeOf(obj)===Object.prototype&&Object.keys(obj).length===keys.length&&keys.every(k=>Object.hasOwn(obj,k));
  if(!exact(old,['inputSources','outputAssignments','xlrPatch','fxInputRoutes'])||
     !exact(old.inputSources,Object.keys(fresh.inputSources))||!exact(old.outputAssignments,Object.keys(fresh.outputAssignments)))invalid();
  for(const [id,a] of Object.entries(old.inputSources)){
    if(!exact(a,['sourceId','component']))invalid();
    const expected=fresh.inputSources[id];
    if(id.startsWith('fxret:')){
      if(a.sourceId!==expected.sourceId||a.component!==expected.component)invalid();
    }else{
      if(!inputPorts.includes(a.sourceId)||a.component!=='mono')invalid();
      const n=id.split(':')[1];
      const defaultPort=id.startsWith('in:')?'port:local-in:'+n:id.startsWith('aux:')&&Number(n)<=4?'port:aux-in:'+n:null;
      fresh.inputSources[id]=a.sourceId===defaultPort?expected:{...a};
    }
  }
  for(const [id,a] of Object.entries(old.outputAssignments)){
    if(!exact(a,['sourceId','component'])||typeof a.sourceId!=='string'||! /^(bus:|matrix:|main:)/.test(a.sourceId))invalid();
    fresh.outputAssignments[id]=assignment(a.sourceId,a.component);
  }
  fresh.xlrPatch=old.xlrPatch;fresh.fxInputRoutes=old.fxInputRoutes;
  return {...value,schemaVersion:2,console:{...value.console,routing:fresh}};
}
