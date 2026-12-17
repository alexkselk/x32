import { FX_SLOTS, BUSES } from '../core/registry/entities.js';
import { FX_INPUT_SOURCES } from '../core/routing/model.js';
import { linkedPair, linkedSendIds } from '../core/routing/stereo.js';
import { findParameter } from '../core/registry/parameters.js';

const el=(tag,cls,text)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(text!==undefined)n.textContent=text;return n;};
const button=(text,cls='process-band')=>{const b=el('button',cls,text);b.type='button';return b;};
const pressed=(b,on)=>b.setAttribute('aria-pressed',String(!!on));
const names={'off':'Off','hall':'Hall Reverb','stereo-delay':'Stereo Delay'};
const sources=new Map([['off','Off'],...BUSES.map(b=>[b.id,b.label])]);
const parameterFields=[
  ['preDelayMs','Pre Delay','hall'],['decaySec','Decay','hall'],['size','Size','hall'],['dampHz','Damping','hall'],
  ['timeL','Time L','stereo-delay'],['timeR','Time R','stereo-delay'],['feedbackL','Feedback L','stereo-delay'],
  ['feedbackR','Feedback R','stereo-delay'],['highCutHz','Feed Hi Cut','stereo-delay']
];
const currentBusIds=route=>[...new Set([route.L,route.R])].filter(id=>id!=='off');

/** An explicit teaching shortcut, atomic and cycle-checked by project.restore. */
export function prepareFxExample(state,slot){
  const next=structuredClone(state),c=next.console,ch=c.channels[next.session.selectedChannelId],p=c.fx[slot]?.parameters;
  const route=c.routing.fxInputRoutes[slot],buses=route&&currentBusIds(route);
  if(!p||!buses?.length||!['input','aux'].includes(ch?.type))return null;
  if(p['fx.algorithm']==='off')p['fx.algorithm']='hall';
  for(const bus of buses){
    const send=c.sends['send:'+ch.id+'>'+bus];
    for(const id of linkedSendIds(next,send))Object.assign(c.sends[id].parameters,{'send.levelDb':-10,'send.tap':'post-fader','send.muted':false,'send.subgroupAssigned':false});
    for(const id of linkedPair(next,bus)??[bus])Object.assign(c.channels[id].parameters,{'channel.faderDb':0,'channel.muted':false});
  }
  for(const side of ['L','R']){
    const id='fxret:'+slot.split(':')[1]+':'+side,ret=c.channels[id].parameters;
    Object.assign(ret,{'channel.faderDb':-8,'channel.pan':linkedPair(next,id)?0:side==='L'?-1:1,'channel.mainAssign':true,'channel.muted':false});
    p['fx.mute'+side]=false;
  }
  next.session.sof.active=false;
  next.session.banks.left='aux-usb-fx';
  next.session.banks.right=Number(buses[0].split(':')[1])<=8?'buses-1-8':'buses-9-16';
  return next;
}
export function mountFxPanel(store,host){
  let selected='fx:01',draft=null,lastMeterSlot=null;
  const rack=el('div','fx-rack'),slots=[];
  const message=el('p','fx-message');
  const msg=(text,error=false)=>{message.textContent=text;message.dataset.error=String(error);};
  for(const desc of FX_SLOTS){
    const b=button('', 'fx-slot');b.disabled=desc.id>'fx:04';
    b.addEventListener('click',()=>{selected=desc.id;draft=null;msg('');render(store.getState());});rack.append(b);slots.push({b,desc});
  }
  const header=el('div','fx-header'),algorithmLabel=el('label','fx-algorithm','Algorithm'),algorithm=el('select','');
  for(const [v,label] of Object.entries(names)){const opt=el('option','',label);opt.value=v;algorithm.append(opt);}
  algorithm.setAttribute('aria-label','FX Algorithm');algorithmLabel.append(algorithm);
  const routeBox=el('div','fx-route'),sourceSelects={},routeApply=button('Подтвердить входы','secondary'),routeCancel=button('Отмена','secondary');
  for(const side of ['L','R']){
    const label=el('label','fx-route-label','Input '+side),sel=el('select','');sel.setAttribute('aria-label','FX Input '+side);
    for(const id of FX_INPUT_SOURCES){const opt=el('option','',sources.get(id));opt.value=id;sel.append(opt);}
    label.append(sel);routeBox.append(label);sourceSelects[side]=sel;
    sel.addEventListener('change',()=>{
      draft={slot:selected,revision:draft?.revision??store.getState().revision,value:{L:sourceSelects.L.value,R:sourceSelects.R.value}};
      msg('Входы изменятся после подтверждения.');render(store.getState());
    });
  }
  routeBox.append(routeApply,routeCancel);header.append(algorithmLabel,routeBox);
  const lrLink=button('L/R LINK','process-band');
  lrLink.id='fx-lr-link';lrLink.setAttribute('aria-label','FX L/R Link');
  lrLink.title='Связать Time, Feedback и Mute L/R; при включении значения L копируются в R. Входы и возвраты независимы.';
  lrLink.addEventListener('click',()=>set('fx.lrLinked',!store.getState().console.fx[selected].parameters['fx.lrLinked']));
  algorithmLabel.append(lrLink);
  const meters=el('div','fx-meters'),meterFields=[],sideControls=[];
  for(const side of ['L','R']){
    const b=button('MUTE '+side,'send-mute'),group=el('div','fx-meter-side');
    const lr=button('RET '+side+' → LR','fx-lr-assign');
    lr.setAttribute('aria-label','FX Return '+side+' Main LR');
    lr.title='Назначить соответствующий FX Return в Main LR; громкость регулируется фейдером возврата.';
    for(const label of ['IN','WET']){
      const box=el('label','fx-meter-label',label+' '+side),meter=el('meter','fx-meter');meter.min=-60;meter.max=0;meter.value=-60;
      meter.setAttribute('aria-label','FX '+label+' '+side);box.append(meter);group.append(box);
      meterFields.push({meter,side,prefix:label==='IN'?'fx-in:':'fx-out:'});
    }
    group.append(b,lr);meters.append(group);sideControls.push({side,mute:b,lr});
    b.addEventListener('click',()=>{const p=store.getState().console.fx[selected].parameters;set('fx.mute'+side,!p['fx.mute'+side]);});
    lr.addEventListener('click',()=>{
      const s=store.getState(),targetId='fxret:'+selected.split(':')[1]+':'+side;
      const value=!s.console.channels[targetId].parameters['channel.mainAssign'];
      const r=store.dispatch({type:'parameter.set',actor:'user',targetId,parameterId:'channel.mainAssign',value,expectedRevision:s.revision});
      msg(r.ok?'FX Return '+side+(value?' назначен в Main LR.':' отключён от Main LR; другие посылы не изменены.'):r.error.code+': '+r.error.message,!r.ok);
    });
  }
  const controls=el('div','process-grid fx-controls'),fields=[];
  for(const [key,label,kind] of parameterFields){
    const id='fx.'+key,d=findParameter(id),wrap=el('label','process-control'),name=el('span','process-label',label),read=el('output','process-value'),range=el('input','process-slider');
    range.type='range';range.min=String(d.range[0]);range.max=String(d.range[1]);range.step=String(d.step);
    range.setAttribute('aria-label',label);wrap.append(name,read,range);controls.append(wrap);
    let gesture=null;
    range.addEventListener('pointerdown',()=>{gesture={slot:selected,revision:store.getState().revision};});
    for(const event of ['pointerup','pointercancel','lostpointercapture','blur'])range.addEventListener(event,()=>{gesture=null;});
    range.addEventListener('input',()=>{
      if(gesture&&(gesture.blocked||gesture.slot!==selected||gesture.revision!==store.getState().revision)){gesture.blocked=true;render(store.getState());return;}
      const r=set(id,Number(range.value));if(gesture){if(r.ok)gesture.revision=r.revision;else gesture.blocked=true;}
    });
    fields.push({id,d,wrap,read,range,kind});
  }
  const footer=el('div','fx-footer'),example=button('Подготовить посыл SELECT → FX','secondary'),returnBank=button('FX Return фейдеры','secondary'),hint=el('span','fx-hint');
  footer.append(example,returnBank,hint);
  host.append(rack,header,meters,controls,footer,message);
  function set(parameterId,value){
    const r=store.dispatch({type:'parameter.set',actor:'user',targetId:selected,parameterId,value,expectedRevision:store.getState().revision});
    msg(r.ok?'':r.error.code+': '+r.error.message,!r.ok);render(store.getState());return r;
  }
  algorithm.addEventListener('change',()=>set('fx.algorithm',algorithm.value));
  routeApply.addEventListener('click',()=>{
    if(!draft)return;const d=draft;draft=null;
    const r=store.dispatch({type:'routing.commit',actor:'user',routeKind:'fx-input',targetId:d.slot,value:d.value,expectedRevision:d.revision});
    msg(r.ok?'Входы подтверждены.':r.error.code+': '+r.error.message,!r.ok);render(store.getState());
  });
  routeCancel.addEventListener('click',()=>{draft=null;msg('');render(store.getState());});
  example.addEventListener('click',()=>{
    const s=store.getState(),next=prepareFxExample(s,selected);if(!next)return;
    const r=store.dispatch({type:'project.restore',actor:'user',json:JSON.stringify(next),expectedRevision:s.revision});
    msg(r.ok?'Посыл и возвраты настроены. Управляйте FX Return L/R фейдерами.':r.error.code+': '+(r.error.issues?.[0]?.message??r.error.message),!r.ok);
  });
  returnBank.addEventListener('click',()=>{
    if(store.getState().session.sof.active)store.dispatch({type:'sof.set',actor:'user',active:false});
    store.dispatch({type:'bank.select',actor:'user',side:'left',layer:'aux-usb-fx'});
  });
  function render(s){
    const p=s.console.fx[selected].parameters,route=s.console.routing.fxInputRoutes[selected],alg=p['fx.algorithm'];
    if(lastMeterSlot!==selected){for(const m of meterFields)m.meter.value=-60;lastMeterSlot=selected;}
    for(const {b,desc} of slots){
      const params=s.console.fx[desc.id].parameters;
      b.textContent=desc.label+' · '+(params?names[params['fx.algorithm']]:'Insert (далее)');
      pressed(b,desc.id===selected);
    }
    algorithm.value=alg;pressed(lrLink,p['fx.lrLinked']);lrLink.textContent='L/R LINK '+(p['fx.lrLinked']?'ON':'OFF');
    for(const side of ['L','R'])sourceSelects[side].value=draft?.value[side]??route[side];
    routeApply.disabled=!draft;routeCancel.disabled=!draft;
    for(const {side,mute,lr} of sideControls){
      pressed(mute,p['fx.mute'+side]);mute.disabled=alg==='off';
      const assigned=s.console.channels['fxret:'+selected.split(':')[1]+':'+side].parameters['channel.mainAssign'];
      pressed(lr,assigned);lr.textContent='RET '+side+' → LR '+(assigned?'ON':'OFF');
    }
    controls.hidden=alg==='off';
    for(const f of fields){
      f.wrap.hidden=f.kind!==alg;f.range.disabled=f.kind!==alg;
      const v=p[f.id];f.range.value=String(v);f.read.textContent=v+' '+f.d.unit;f.range.setAttribute('aria-valuetext',f.read.textContent);
    }
    const ch=s.console.channels[s.session.selectedChannelId],buses=currentBusIds(route);
    example.disabled=!['input','aux'].includes(ch.type)||!buses.length||!!draft;
    hint.textContent=example.disabled?'Выберите входной канал и назначьте Mix Bus.':'Пример: '+ch.label+' → '+buses.map(id=>sources.get(id)).join(' / ')+' (−10 dB), Bus 0 dB, Return L/R −8 dB → Main LR.';
  }
  store.subscribe(render);render(store.getState());
  return {renderMeters(t){
    for(const {meter,side,prefix} of meterFields){
      const m=t?.valid?t.taps?.[prefix+selected+':'+side]:null;
      meter.value=m?Math.max(-60,Math.min(0,m.peakDbfs)):-60;
      meter.setAttribute('aria-valuetext',m?(m.peakDbfs===-Infinity?'−∞ dBFS':m.peakDbfs.toFixed(1)+' dBFS'):'Нет измерения');
    }
  }};
}
