import { getControlBinding, getBankBindings } from './bindings.js';

function normalContext(state){
  return state.session.sof.active?{...state,session:{...state.session,sof:{...state.session.sof,active:false}}}:state;
}
export const surfaceBaseBinding=(state,controlId)=>getControlBinding(normalContext(state),controlId);
export function surfaceChannelIds(state){
  const normal=normalContext(state);
  return [...new Set([...getBankBindings(normal,'left'),...getBankBindings(normal,'right')].map(b=>b?.targetId).filter(id=>id&&state.console.channels[id]))];
}
export const surfaceMeterId=(channelId,component='mono')=>`surface:${channelId}:${component}`;
