// Fixed adjacent pairs, including the two discrete FX return channels.
import { CHANNELS } from '../registry/entities.js';
const pairs=[];
for(const type of ['input','aux','fxReturn','bus','matrix']){
  const list=CHANNELS.filter(c=>c.type===type);
  for(let i=0;i<list.length;i+=2)pairs.push(Object.freeze([list[i].id,list[i+1].id]));
}
export const STEREO_PAIRS=Object.freeze(pairs);
const pairById=new Map(pairs.flatMap(pair=>pair.map(id=>[id,pair])));
export const stereoPair=id=>pairById.get(id)??null;
export const stereoSide=id=>{const pair=stereoPair(id);return pair?(id===pair[0]?'L':'R'):null;};
export const linkedPair=(state,id)=>{
  const pair=stereoPair(id);
  return pair?.every(x=>state.console.channels[x]?.parameters['channel.stereoLinked']===true)?pair:null;
};
export const linkedPartner=(state,id)=>linkedPair(state,id)?.find(x=>x!==id)??null;
// Shared processing controls, not physical input, trim, polarity or routing.
export const isLinkedChannelParameter=key=>['channel.faderDb','channel.muted','channel.mainAssign','channel.monoAssign','channel.monoLevelDb','channel.pan','channel.hpfEnabled','channel.hpfHz'].includes(key)||
  /^(eq\.|gate\.|dynamics\.)/.test(key);
export function linkedSendIds(state,send){
  const sources=linkedPair(state,send.sourceId)??[send.sourceId],destinations=linkedPair(state,send.destinationId)??[send.destinationId];
  return sources.flatMap(src=>destinations.map(dst=>'send:'+src+'>'+dst)).filter(id=>Object.hasOwn(state.console.sends,id));
}
export const FX_LINKED_FIELDS=Object.freeze(['time','feedback','mute']);
export const stereoBalance=(pan,side)=>side==='L'?1-Math.max(0,pan):1+Math.min(0,pan);
export const monoPan=(pan,side)=>side==='L'?Math.cos(Math.PI*(pan+1)/4):Math.sin(Math.PI*(pan+1)/4);

// Copy only touched collection/entity branches, even during a fader drag.
export function parameterPatch(state){
  const console={...state.console},changed=new Map();
  const next={...state,console};
  function set(collection,id,key,value){
    const entity=console[collection][id];
    if(!entity?.parameters||!Object.hasOwn(entity.parameters,key)||entity.parameters[key]===value)return;
    if(console[collection]===state.console[collection])console[collection]={...console[collection]};
    console[collection][id]={...entity,parameters:{...entity.parameters,[key]:value}};
    const path=['console',collection,id,'parameters',key];changed.set(path.join('.'),path);
  }
  return {next,set,paths:()=>[...changed.values()]};
}
