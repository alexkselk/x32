import { createInitialState } from '../../core/state/initialState.js';
import { linkedPair, linkedPartner } from '../../core/routing/stereo.js';
import { DEMO_TRACKS } from './virtualSources.js';

// The starter mix is deliberately separate from the audio transport.
// Only the documented strip controls are changed; routing, processing and
// session context remain exactly as the user left them.
export function prepareDemoMix(current,tracks=DEMO_TRACKS){
  const state=structuredClone(current),changes=[];
  function set(id,key,value){
    const p=state.console.channels[id].parameters;
    if(p[key]===value)return;
    changes.push({id,key,before:p[key],after:value});p[key]=value;
  }
  for(const t of tracks){
    const pair=linkedPair(state,t.channelId);
    if(pair&&pair[0]!==t.channelId)continue;
    for(const id of pair??[t.channelId]){
      set(id,'channel.mainAssign',true);
      set(id,'channel.faderDb',t.levelDb);
      set(id,'channel.pan',pair?0:t.pan);
      set(id,'channel.muted',false);
    }
  }
  set('main:LR','channel.faderDb',0);set('main:LR','channel.muted',false);
  return {state,changes};
}
export function undoDemoMix(current,changes){
  const state=structuredClone(current);
  for(const {id,key,before,after} of changes){
    const p=state.console.channels[id].parameters;
    // Do not undo subsequent manual edits or unrelated settings.
    const partner=linkedPartner(state,id);
    if(partner){
      const peer=changes.find(c=>c.id===partner&&c.key===key);
      if(!peer||peer.before!==before||peer.after!==after||
          p[key]!==after||state.console.channels[partner].parameters[key]!==after)continue;
      state.console.channels[partner].parameters[key]=before;
    }
    if(p[key]===after)p[key]=before;
  }
  return state;
}
export function createDemoState(){return prepareDemoMix(createInitialState()).state;}
