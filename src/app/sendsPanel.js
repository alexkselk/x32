import { CHANNELS,MATRICES,MATRIX_SOURCES,BUSES,SOURCES } from '../core/registry/entities.js';
import { isSubgroupSend, effectiveSendDb } from '../core/routing/model.js';
import { linkedPair, stereoSide } from '../core/routing/stereo.js';
import { selectParameter } from '../core/selectors/bindings.js';
import { dbToPosition,positionToDb,displayDb,FADER_MAX } from './faderScale.js';

const el=(tag,cls,text)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(text!==undefined)n.textContent=text;return n;};
const button=(text,cls)=>{const b=el('button',cls,text);b.type='button';return b;};
const pressed=(b,on)=>b.setAttribute('aria-pressed',String(!!on));
const names=new Map(CHANNELS.map(c=>[c.id,c.label]));
const tapItems=[['pre-eq','Pre EQ'],['post-eq','Post EQ'],['pre-fader','Pre Fader'],['post-fader','Post Fader'],['subgroup','Subgroup']];
export function sendContext(state){
  const id=state.session.selectedChannelId,ch=state.console.channels[id];
  if(['input','aux','fxReturn'].includes(ch.type))return {mode:'mix',size:4,items:BUSES.map(b=>({id:`send:${id}>${b.id}`,label:b.label}))};
  if(['bus','main'].includes(ch.type))return {mode:'matrix',size:6,items:MATRICES.map(m=>({id:`send:${id}>${m.id}`,label:m.label}))};
  return {mode:'matrix-in',size:6,items:MATRIX_SOURCES.map(s=>({id:`send:${s.id}>${id}`,label:s.label}))};
}
export function mountSendsPanel(store,host){
  const top=el('div','send-top'),heading=el('strong','send-heading'),banks=el('div','send-banks'),grid=el('div','send-grid');
  top.append(heading,banks);host.append(top,grid);
  let page=0,selected=null,mode=null,slots=[];
  const nav=Array.from({length:4},(_,i)=>{const b=button('','process-band');b.addEventListener('click',()=>{page=i;render(store.getState());});banks.append(b);return b;});
  function set(targetId,parameterId,value,revision){
    return store.dispatch({type:'parameter.set',actor:'user',targetId,parameterId,value,expectedRevision:revision});
  }
  for(let i=0;i<6;i++){
    const root=el('div','send-slot'),title=el('strong','send-label'),read=el('output','send-read');
    const range=el('input','process-slider');range.type='range';range.min='0';range.max=String(FADER_MAX);range.step='1';
    const meter=el('meter','send-meter');meter.min=-60;meter.max=0;meter.value=-60;meter.setAttribute('aria-label','Уровень посыла');
    const bottom=el('div','send-actions'),tap=el('select','send-tap'),mute=button('MUTE','send-mute'),sub=button('SUB','send-sub');
    for(const [v,label] of tapItems){const opt=el('option','',label);opt.value=v;tap.append(opt);}
    const panBox=el('label','send-pan-box'),panLabel=el('span','send-pan-label','PAN'),panRead=el('output','send-pan-value','C'),pan=el('input','process-slider');
    pan.type='range';pan.min='-1';pan.max='1';pan.step='.01';panBox.append(panLabel,panRead,pan);
    bottom.append(tap,mute,sub);root.append(title,read,range,meter,bottom,panBox);grid.append(root);
    const slot={root,title,read,range,tap,mute,sub,meter,panBox,panLabel,panRead,pan,id:null,tapKey:null,gesture:null,panGesture:null};
    const param=(s,id)=>slot.id?selectParameter(s,slot.id,id):null;
    const write=(id,value)=>{const s=store.getState(),p=param(s,id);if(p)set(p.targetId,p.parameterId,value,p.revision);};
    range.addEventListener('pointerdown',()=>{const p=param(store.getState(),'send.levelDb');slot.gesture=p?{id:p.targetId,revision:p.revision}:null;});
    for(const event of ['pointerup','pointercancel','lostpointercapture','blur'])range.addEventListener(event,()=>{slot.gesture=null;});
    range.addEventListener('input',()=>{
      const s=store.getState(),p=param(s,'send.levelDb'),subgroup=isSubgroupSend(s.console.sends[slot.id]),g=slot.gesture;
      if(!p||subgroup||g?.blocked||(g&&(g.id!==p.targetId||g.revision!==p.revision))){if(g)slot.gesture={blocked:true};render(s);return;}
      const r=set(p.targetId,p.parameterId,positionToDb(Number(range.value)),p.revision);
      if(g){if(r.ok)g.revision=r.revision;else slot.gesture={blocked:true};}if(!r.ok)render(s);
    });
    pan.addEventListener('pointerdown',()=>{const p=param(store.getState(),'send.pan');slot.panGesture=p?{id:p.targetId,revision:p.revision}:null;});
    for(const event of ['pointerup','pointercancel','lostpointercapture','blur'])pan.addEventListener(event,()=>{slot.panGesture=null;});
    pan.addEventListener('input',()=>{
      const s=store.getState(),p=param(s,'send.pan'),g=slot.panGesture;
      if(!p||pan.disabled||g?.blocked||(g&&(g.id!==p.targetId||g.revision!==p.revision))){if(g)slot.panGesture={blocked:true};render(s);return;}
      const r=set(p.targetId,p.parameterId,Number(pan.value),p.revision);
      if(g){if(r.ok)g.revision=r.revision;else slot.panGesture={blocked:true};}
      if(!r.ok)render(s);
    });
    pan.addEventListener('dblclick',()=>{if(!pan.disabled)write('send.pan',0);});
    range.addEventListener('dblclick',()=>{if(!isSubgroupSend(store.getState().console.sends[slot.id]))write('send.levelDb',0);});
    mute.addEventListener('click',()=>{const p=param(store.getState(),'send.muted');if(p)write(p.parameterId,!p.value);});
    sub.addEventListener('click',()=>{const p=param(store.getState(),'send.subgroupAssigned');if(p)write(p.parameterId,!p.value);});
    tap.addEventListener('change',()=>{if(slot.tapKey&&!isSubgroupSend(store.getState().console.sends[slot.id]))write(slot.tapKey,tap.value);});
    slots.push(slot);
  }
  function render(s){
    const c=sendContext(s),id=s.session.selectedChannelId;
    if(selected!==id||mode!==c.mode){page=0;selected=id;mode=c.mode;}
    const pages=Math.ceil(c.items.length/c.size);page=Math.min(page,pages-1);
    heading.textContent=c.mode==='mix'?'Посылы → Mix Bus':c.mode==='matrix'?'Посылы → Matrix':'Входящие посылы Bus / Main → '+names.get(id);
    nav.forEach((b,i)=>{b.hidden=i>=pages;b.textContent=c.mode==='matrix'?'Matrix 1–6':`${i*c.size+1}–${Math.min(c.items.length,(i+1)*c.size)}`;pressed(b,page===i);});
    grid.style.gridTemplateColumns=`repeat(${c.size},minmax(0,1fr))`;
    slots.forEach((slot,i)=>{
      const item=i<c.size?c.items[page*c.size+i]:null;slot.root.hidden=!item;
      if(slot.id!==item?.id){slot.id=item?.id??null;slot.meter.value=-60;}
      if(!item)return;
      const send=s.console.sends[item.id],p=send.parameters,subgroup=isSubgroupSend(send),subLevel=effectiveSendDb(send);
      const destPair=linkedPair(s,send.destinationId),sourceStereo=send.sourceId==='main:LR'||!!linkedPair(s,send.sourceId);
      const side=destPair?stereoSide(send.destinationId):null;
      slot.title.textContent=item.label+(destPair?' · '+side+' LINK':'');slot.title.title=names.get(send.sourceId)+' → '+names.get(send.destinationId);slot.tapKey=send.type==='matrixSend'?'matrixSend.tap':'send.tap';
      slot.range.disabled=subgroup;slot.range.value=String(dbToPosition(subgroup?subLevel:p['send.levelDb']));
      slot.read.textContent=subgroup?(subLevel===0?'0 dB · SUB':'SUB OFF'):displayDb(p['send.levelDb'])+' dB';
      slot.range.setAttribute('aria-label',item.label+' send level');slot.range.setAttribute('aria-valuetext',slot.read.textContent);
      slot.meter.setAttribute('aria-label',item.label+' уровень посыла');
      // Keep native select stable when the bank changes; hide inapplicable taps.
      for(const opt of Array.from(slot.tap.children))opt.hidden=send.type==='matrixSend'&&['pre-eq','post-eq','subgroup'].includes(opt.value);
      slot.tap.disabled=subgroup;slot.tap.value=subgroup?'subgroup':p[slot.tapKey];slot.tap.setAttribute('aria-label',item.label+' tap');
      slot.panBox.hidden=!destPair||((c.mode==='mix'||c.mode==='matrix')&&side==='R');slot.pan.disabled=slot.panBox.hidden;
      slot.panLabel.textContent=sourceStereo?'BAL':'PAN';
      const panValue=p['send.pan'];slot.pan.value=String(panValue);slot.panRead.textContent=panValue===0?'C':(panValue<0?'L ':'R ')+Math.round(Math.abs(panValue)*100);
      slot.pan.setAttribute('aria-label',item.label+(sourceStereo?' send balance':' send pan'));slot.pan.setAttribute('aria-valuetext',slot.panRead.textContent);
      slot.sub.hidden=send.type==='matrixSend';pressed(slot.sub,p['send.subgroupAssigned']);pressed(slot.mute,p['send.muted']);slot.mute.setAttribute('aria-label',item.label+' send mute');slot.sub.setAttribute('aria-label',item.label+' subgroup');
    });
  }
  store.subscribe(render);render(store.getState());
  return {renderMeters(t){for(const slot of slots){const m=t?.valid&&slot.id?t.taps?.[slot.id]:null;slot.meter.value=m?Math.max(-60,Math.min(0,m.peakDbfs)):-60;slot.meter.setAttribute('aria-valuetext',m?(m.peakDbfs===-Infinity?'−∞ dBFS':m.peakDbfs.toFixed(1)+' dBFS'):'Нет измерения');}}};
}
