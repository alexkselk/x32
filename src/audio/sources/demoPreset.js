import { createInitialState } from '../../core/state/initialState.js';
import { DEMO_TRACKS } from './virtualSources.js';

// The starter mix is deliberately separate from the audio transport.
// Only the documented strip controls are changed; routing, processing and
// session context remain exactly as the user left them.
export function prepareDemoMix(current){
  const state=structuredClone(current),changes=[];
  function set(id,key,value){
    const p=state.console.channels[id].parameters;
    if(p[key]===value)return;
    changes.push({id,key,before:p[key],after:value});p[key]=value;
  }
  for(const t of DEMO_TRACKS){
    set(t.channelId,'channel.mainAssign',true);
    set(t.channelId,'channel.faderDb',t.levelDb);
    set(t.channelId,'channel.pan',t.pan);
    set(t.channelId,'channel.muted',false);
  }
  set('main:LR','channel.faderDb',0);set('main:LR','channel.muted',false);
  return {state,changes};
}
export function undoDemoMix(current,changes){
  const state=structuredClone(current);
  for(const {id,key,before,after} of changes){
    const p=state.console.channels[id].parameters;
    // Do not undo subsequent manual edits or unrelated settings.
    if(p[key]===after)p[key]=before;
  }
  return state;
}
export function createDemoState(){return prepareDemoMix(createInitialState()).state;}
