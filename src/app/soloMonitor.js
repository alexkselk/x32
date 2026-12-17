import { linkedPair } from '../core/routing/stereo.js';

// Local monitor selection only: never write scene parameters or command history.
export function createSoloMonitor(store){
  const selected=new Set(),listeners=new Set();
  const getIds=()=>[...selected].sort();
  const getEffectiveIds=(state=store.getState())=>[...new Set(getIds().flatMap(id=>linkedPair(state,id)??[id]).filter(id=>Object.hasOwn(state.console.channels,id)))].sort();
  const notify=()=>{for(const fn of listeners)fn(getIds());};
  return Object.freeze({getIds,getEffectiveIds,
    toggle(id){
      const state=store.getState();
      if(!Object.hasOwn(state.console.channels,id))return;
      const pair=linkedPair(state,id)??[id];
      const active=pair.some(x=>selected.has(x));
      for(const x of pair)if(active)selected.delete(x);else selected.add(x);
      notify();
    },
    clear(){if(selected.size){selected.clear();notify();}},
    subscribe(fn){listeners.add(fn);return ()=>listeners.delete(fn);}
  });
}
