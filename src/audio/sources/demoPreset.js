import { createInitialState } from '../../core/state/initialState.js';
import { DEMO_TRACKS } from './virtualSources.js';
export function createDemoState(){
  const state=createInitialState();
  for(const t of DEMO_TRACKS){
    const p=state.console.channels[t.channelId].parameters;
    p['channel.mainAssign']=true;p['channel.faderDb']=t.levelDb;p['channel.pan']=t.pan;p['channel.muted']=false;
  }
  state.console.channels['main:LR'].parameters['channel.faderDb']=0;
  return state;
}
