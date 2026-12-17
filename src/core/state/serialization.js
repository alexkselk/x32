import { MATRIX_SENDS } from '../registry/entities.js';
import { makeParameters } from '../registry/parameters.js';
import { parametersFor } from '../registry/parameters.js';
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
  if(value?.schemaVersion===2) value=migrateV2(value);
  if(value?.schemaVersion===3) value=migrateV3(value);
  if(value?.schemaVersion===4) value=migrateV4(value);
  if(value?.schemaVersion===5) value=migrateV5(value);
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

const newParameter=id=>id.startsWith('eq.')||id.startsWith('gate.')||id.startsWith('dynamics.')||id.startsWith('channel.hpf');
function migrateV2(value){
  // Only additive schema-3 fields; canonical validator still rejects all other omissions/unknowns.
  for(const ch of Object.values(value.console?.channels??{})){
    if(!ch?.parameters||Object.getPrototypeOf(ch.parameters)!==Object.prototype)continue;
    for(const p of parametersFor(ch.type))if(newParameter(p.parameterId)&&!Object.hasOwn(ch.parameters,p.parameterId))
      ch.parameters[p.parameterId]=p.defaultValue;
  }
  return {...value,schemaVersion:3};
}

function migrateV3(value){
  for(const ch of Object.values(value.console?.channels??{})){
    if(!ch?.parameters||Object.getPrototypeOf(ch.parameters)!==Object.prototype)continue;
    for(const p of parametersFor(ch.type))if(['channel.monoAssign','channel.monoLevelDb','channel.matrixPolarityInverted'].includes(p.parameterId)&&!Object.hasOwn(ch.parameters,p.parameterId))ch.parameters[p.parameterId]=p.defaultValue;
  }
  const sends=value.console?.sends;
  if(sends&&Object.getPrototypeOf(sends)===Object.prototype){
    for(const d of MATRIX_SENDS)if(!Object.hasOwn(sends,d.id))sends[d.id]={...d,parameters:makeParameters(d.type)};
    for(const send of Object.values(sends))if(send?.type==='send'&&send.parameters&&Object.getPrototypeOf(send.parameters)===Object.prototype&&!Object.hasOwn(send.parameters,'send.subgroupAssigned'))send.parameters['send.subgroupAssigned']=false;
  }
  return {...value,schemaVersion:4};
}

function migrateV4(value){
  const fx=value.console?.fx,routes=value.console?.routing?.fxInputRoutes;
  for(let i=1;i<=4;i++){
    const id='fx:0'+i;
    if(fx?.[id]&&Object.getPrototypeOf(fx[id])===Object.prototype&&!Object.hasOwn(fx[id],'parameters'))
      fx[id].parameters=makeParameters('fx');
    if(typeof routes?.[id]==='string')routes[id]={L:routes[id],R:routes[id]};
  }
  return {...value,schemaVersion:5};
}

function migrateV5(value){
  // Add-only migration; preserve every existing independent channel and FX side.
  for(const collection of ['channels','sends','fx']){
    for(const entity of Object.values(value.console?.[collection]??{})){
      if(!entity?.parameters||Object.getPrototypeOf(entity.parameters)!==Object.prototype)continue;
      for(const id of ['channel.stereoLinked','send.pan','fx.lrLinked']){
        const def=parametersFor(entity.type).find(p=>p.parameterId===id);
        if(def&&!Object.hasOwn(entity.parameters,id))entity.parameters[id]=def.defaultValue;
      }
    }
  }
  return {...value,schemaVersion:6};
}
