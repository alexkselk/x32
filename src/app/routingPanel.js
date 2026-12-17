import { createRoutingPreview } from '../core/routing/preview.js';
import { INPUT_BLOCKS, AUX_REMAP, INPUT_SIGNALS, AUX_SIGNALS, inputPorts, OUTPUT_TAPS, AUX_OUT_IDS, P16_IDS, DIGITAL_BLOCKS, DIGITAL_FAMILIES, XLR_BLOCKS, blockKeys, assignment, resolveChannelSource, isSubgroupSend } from '../core/routing/model.js';
import { CHANNELS, ANALOG_OUT_IDS, BUSES, SOURCES, pad } from '../core/registry/entities.js';

const routeKinds=['input-block','aux-remap','channel-source','analog','aux','p16','xlr-block','digital-block'];
const kindNames=['Inputs · блок 8','Aux In · блок 4','Источник канала','Analog Out','Aux / AES-EBU Out','P16 Out','XLR Out · блок 4','Card / AES50 Out · блок 8'];
const outputKinds=['analog','aux','p16'];
const channelTargets=CHANNELS.filter(c=>['input','aux'].includes(c.type)).map(c=>c.id);
const sourceItems=['off',...INPUT_SIGNALS,...AUX_SIGNALS,...inputPorts,...BUSES.map(c=>c.id)];
const outputItems=['off',...CHANNELS.flatMap(c=>c.signalChannels===2?[`${c.id}|L`,`${c.id}|R`]:[c.id]),'monitor|L','monitor|R','talkback'];
const fill=(select,items,preferred)=>{select.replaceChildren();for(const item of items){const [value,label]=Array.isArray(item)?item:[item,item];const option=document.createElement('option');option.value=value;option.textContent=label;select.append(option);}select.value=items.some(i=>(Array.isArray(i)?i[0]:i)===preferred)?preferred:(Array.isArray(items[0])?items[0][0]:items[0])??'';};
const encode=a=>a.component==='mono'?a.sourceId:`${a.sourceId}|${a.component}`;

export function mountRoutingPanel(store){
  const $=id=>document.getElementById(id);
  const draft=createRoutingPreview(store);
  const msg=(text,error=false)=>{$('routing-status').textContent=text;$('routing-status').dataset.error=String(error);};
  function clearDraft(){draft.cancel();$('route-confirm').disabled=true;$('route-cancel').disabled=true;msg('Изменения вступят в силу только после подтверждения.');}
  const targets=kind=>({
    'input-block':blockKeys(4),'aux-remap':['aux'],'channel-source':channelTargets,
    analog:ANALOG_OUT_IDS,aux:AUX_OUT_IDS,p16:P16_IDS,'xlr-block':['01','05','09','13'],
    'digital-block':Object.entries(DIGITAL_FAMILIES).flatMap(([f,n])=>blockKeys(n).map(k=>f+'/'+k)),
  }[kind]);
  const choices=kind=>({'input-block':INPUT_BLOCKS,'aux-remap':AUX_REMAP,'channel-source':sourceItems,analog:outputItems,aux:outputItems,p16:outputItems,'xlr-block':XLR_BLOCKS,'digital-block':DIGITAL_BLOCKS}[kind]);
  function current(){
    const kind=$('route-kind').value,id=$('route-target').value,r=store.getState().console.routing;
    if(kind==='input-block')return r.inputBlocks[id];
    if(kind==='aux-remap')return r.auxRemap;
    if(kind==='channel-source')return r.inputSources[id];
    if(outputKinds.includes(kind))return r[{analog:'outputAssignments',aux:'auxAssignments',p16:'p16Assignments'}[kind]][id];
    if(kind==='xlr-block')return r.xlrPatch['port:xlr-out:'+id];
    if(kind==='digital-block'){const [family,start]=id.split('/');return r.digitalBlocks[family][start];}
  }
  function showActual(){
    const kind=$('route-kind').value,actual=current();
    const resolved=kind==='channel-source'?resolveChannelSource(store.getState(),$('route-target').value):null;
    if(kind==='xlr-block'){const start=Number($('route-target').value),r=store.getState().console.routing; $('route-current').textContent='Текущее назначение: '+Array.from({length:4},(_,i)=>'XLR '+(start+i)+' ← '+r.xlrPatch['port:xlr-out:'+pad(start+i)]).join(' · ');return;}
    $('route-current').textContent='Текущее назначение: '+(typeof actual==='string'?actual:encode(actual)+' · '+(actual.tap??'mono'))+
      (resolved?' → '+resolved.sourceId:'')+(actual?.delayEnabled?' · '+actual.delayMs+' ms':'');
  }
  function loadTarget(){
    clearDraft();
    const kind=$('route-kind').value,actual=current();
    fill($('route-source'),choices(kind),typeof actual==='string'?actual:encode(actual));
    $('route-tap').disabled=!outputKinds.includes(kind);
    $('route-tap').value=actual?.tap??'post-fader';
    $('route-delay').disabled=kind!=='analog';$('route-delay-enabled').disabled=kind!=='analog';
    $('route-delay').value=String(actual?.delayMs??0);$('route-delay-enabled').checked=actual?.delayEnabled??false;
    showActual();
  }
  function loadKind(){const kind=$('route-kind').value;fill($('route-target'),targets(kind));loadTarget();}
  fill($('route-kind'),routeKinds.map((k,i)=>[k,kindNames[i]]),'input-block');
  fill($('route-tap'),OUTPUT_TAPS,'post-fader');
  loadKind();
  $('route-kind').addEventListener('change',loadKind);
  $('route-target').addEventListener('change',loadTarget);
  for(const id of ['route-source','route-tap','route-delay','route-delay-enabled'])$(id).addEventListener('change',clearDraft);
  $('route-preview').addEventListener('click',()=>{
    const kind=$('route-kind').value,id=$('route-target').value,source=$('route-source').value;
    let value=source;
    if(kind==='channel-source')value={sourceId:source,component:'mono'};
    if(outputKinds.includes(kind)){
      const [sourceId,component='mono']=source.split('|');
      const ms=kind==='analog'?Number($('route-delay').value):0;
      value=assignment(sourceId,component,$('route-tap').value,ms,kind==='analog'&&$('route-delay-enabled').checked);
    }
    const result=draft.preview(kind,id,value);
    $('route-confirm').disabled=!result.ok;$('route-cancel').disabled=!result.ok;
    msg(result.ok?`Предпросмотр: ${id} → ${source}. Текущий маршрут не изменился.`:`${result.error.code}: ${result.error.message}`,!result.ok);
  });
  $('route-confirm').addEventListener('click',()=>{
    const result=draft.confirm();loadTarget();
    msg(result.ok?'Маршрут подтверждён. Ревизия '+result.revision:`${result.error.code}: ${result.error.message}`,!result.ok);
  });
  $('route-cancel').addEventListener('click',loadTarget);
  fill($('send-source'),SOURCES.map(c=>[c.id,c.label]),'in:01');
  fill($('send-bus'),BUSES.map(c=>[c.id,c.label]),'bus:01');
  fill($('send-tap'),['pre-eq','post-eq','pre-fader','post-fader','subgroup'],'pre-fader');
  const sendId=()=>`send:${$('send-source').value}>${$('send-bus').value}`;
  function showSend(){
    const send=store.getState().console.sends[sendId()],p=send.parameters;
    $('send-level').value=String(p['send.levelDb']);
    $('send-level').disabled=isSubgroupSend(send);$('send-tap').disabled=isSubgroupSend(send);$('send-tap').value=isSubgroupSend(send)?'subgroup':p['send.tap'];$('send-mute').checked=p['send.muted'];
  }
  showSend();
  for(const id of ['send-source','send-bus'])$(id).addEventListener('change',showSend);
  $('send-apply').addEventListener('click',()=>{
    const raw=$('send-level').value.trim(),level=raw==='-inf'?raw:Number(raw);
    if(raw===''|| (level!=='-inf'&&(!Number.isFinite(level)||level< -90||level>10))){$('send-status').textContent='Уровень: -inf или −90…+10 дБ.';return;}
    const tap=$('send-tap').value,muted=$('send-mute').checked,targetId=sendId();
    // Level first: a rejected cycle cannot cause partial tap/mute changes.
    for(const [parameterId,value] of (isSubgroupSend(store.getState().console.sends[targetId])?[['send.muted',muted]]:[['send.levelDb',level],['send.tap',tap],['send.muted',muted]])){
      const res=store.dispatch({type:'parameter.set',actor:'user',targetId,parameterId,value});
      if(!res.ok){$('send-status').textContent=res.error.code+': '+res.error.message;showSend();return;}
    }
    $('send-status').textContent='Посыл применён.';showSend();
  });
  store.subscribe(()=>{showActual();showSend();});
}
