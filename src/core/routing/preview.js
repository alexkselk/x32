import { applyRoute } from './model.js';
// A preview is local, ephemeral, and never modifies the project or the graph.
// Confirmation uses the exact revision observed at preview time.
export function createRoutingPreview(store) {
  let pending=null;
  return Object.freeze({
    preview(routeKind,targetId,value){
      pending=null;
      const state=store.getState();
      let captured;try{captured=structuredClone(value);}catch{return {ok:false,error:{code:'INVALID_ROUTE',message:'Invalid route value'}};}
      const result=applyRoute(state,routeKind,targetId,captured);
      if(!result.ok)return result;
      pending={routeKind,targetId,value:captured,expectedRevision:state.revision};
      return {ok:true,pending:structuredClone(pending)};
    },
    getPending(){return pending?structuredClone(pending):null;},
    cancel(){pending=null;},
    confirm(){
      if(!pending)return {ok:false,error:{code:'NO_PREVIEW',message:'No pending route'}};
      const draft=pending;pending=null;
      return store.dispatch({type:'routing.commit',actor:'user',...draft});
    },
  });
}
