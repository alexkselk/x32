import { CHANNELS,DCA_GROUPS,pad } from '../core/registry/entities.js';
import { getControlBinding,selectEffectiveMute,selectParameter } from '../core/selectors/bindings.js';
import { surfaceBaseBinding,surfaceMeterId } from '../core/selectors/surface.js';
import { resolveChannelSource, isSubgroupSend, effectiveSendDb } from '../core/routing/model.js';
import { linkedPair, stereoSide } from '../core/routing/stereo.js';
import { DEMO_TRACKS } from '../audio/sources/virtualSources.js';
import { createSoloMonitor } from './soloMonitor.js';
import { positionToDb,dbToPosition,displayDb,FADER_MAX } from './faderScale.js';

const labels=new Map([...CHANNELS,...DCA_GROUPS].map(x=>[x.id,x.label]));

const shortSource=id=>id?.replace('port:local-in:','Local ').replace('port:aux-in:','Aux ').replace('port:usb-playback:','USB ').replace('port:aes50-a-in:','AES A ').replace('port:aes50-b-in:','AES B ').replace('port:card-in:','Card ')??'';
const element=(tag,className,text)=>{
  const el=document.createElement(tag);if(className)el.className=className;if(text!==undefined)el.textContent=text;return el;
};
const button=(className,text)=>{const el=element('button',className,text);el.type='button';return el;};
const pressed=(el,on)=>el.setAttribute('aria-pressed',String(!!on));
const isSameBinding=(a,b)=>a&&b&&a.targetId===b.targetId&&a.parameterId===b.parameterId;
function buildMeter(){
  const shell=element('div','surface-meter'),fill=element('div','surface-meter-fill');
  shell.setAttribute('role','meter');shell.setAttribute('aria-valuemin','-60');shell.setAttribute('aria-valuemax','0');
  shell.setAttribute('aria-label','Уровень post-fader');shell.append(fill);return {shell,fill};
}
function meterValue(m,reading){
  const db=reading?.peakDbfs??-Infinity;
  const height=Number.isFinite(db)?Math.max(0,Math.min(100,(db+60)/60*100)):0;
  m.fill.style.height=height+'%';m.shell.dataset.active=String(!!reading);m.shell.dataset.clip=String(db>=0);
  m.fill.dataset.warn=String(db>=-6);m.shell.setAttribute('aria-valuenow',String(Math.max(-60,Math.min(0,db))));
  m.shell.setAttribute('aria-valuetext',!reading?'Нет измерения':db===-Infinity?'−∞ dBFS':db.toFixed(1)+' dBFS');
}

/** One persistent DOM strip per physical control: input events never replace the dragged element. */
export function mountFaderSurface(store,soloMonitor=createSoloMonitor(store)){
  const $=id=>document.getElementById(id);
  const strips=[];let sourceTracks=null,sourceLabels=new Map();
  const dispatch=(type,fields)=>store.dispatch({type,actor:'user',...fields});
  function createStrip(controlId,host,master=false){
    const root=element('div','surface-strip'+(master?' surface-master':''));
    const number=element('div','surface-number');
    const name=element('div','surface-name');
    const select=button('surface-select','SELECT');
    const solo=button('surface-solo','SOLO');
    const mute=button('surface-mute','MUTE');
    const assign=button('surface-assign','LR');
    const well=element('div','surface-well');
    const scale=element('div','surface-scale');
    for(const [db,label] of [[10,'+10'],[0,'0'],[-10,'−10'],[-20,'−20'],[-40,'−40'],['-inf','−∞']]){
      const mark=element('span',db===0?'unity':'',label);mark.style.top=(100-dbToPosition(db)/FADER_MAX*100)+'%';scale.append(mark);
    }
    const slider=element('input','surface-fader');slider.type='range';slider.min='0';slider.max=String(FADER_MAX);slider.step='1';
    slider.setAttribute('aria-orientation','vertical');
    const meters=Array.from({length:master?2:1},buildMeter),meterBox=element('div','surface-meters');
    meterBox.append(...meters.map(m=>m.shell));
    const read=element('output','surface-read');
    well.append(scale,slider,meterBox);
    root.append(number,name,select,mute,assign,well,read,solo);host.append(root);
    let gesture=null;
    const strip={controlId,root,number,name,select,mute,assign,slider,meters,read,solo,baseId:null,binding:null,master,clearGesture:()=>{gesture=null;}};
    strips.push(strip);
    function begin(){
      const b=getControlBinding(store.getState(),controlId);
      gesture=b?{targetId:b.targetId,parameterId:b.parameterId,revision:b.revision}:null;
    }
    slider.addEventListener('pointerdown',begin);
    for(const e of ['pointerup','pointercancel','lostpointercapture','blur'])slider.addEventListener(e,()=>{gesture=null;});
    function setLevel(value){
      const b=getControlBinding(store.getState(),controlId);
      if(isSubgroupSend(store.getState().console.sends[b?.targetId])){update(store.getState());return;}
      if(gesture?.blocked||!b||(gesture&&(!isSameBinding(gesture,b)||gesture.revision!==b.revision))){if(gesture)gesture={blocked:true};update(store.getState());return;}
      const res=dispatch('control.set',{controlId,targetId:b.targetId,parameterId:b.parameterId,value,expectedRevision:b.revision});
      if(gesture){if(res.ok)gesture.revision=res.revision;else gesture={blocked:true};}
    }
    slider.addEventListener('input',()=>setLevel(positionToDb(Number(slider.value))));
    slider.addEventListener('dblclick',()=>{gesture=null;setLevel(0);});
    select.addEventListener('click',()=>{
      const state=store.getState(),b=surfaceBaseBinding(state,controlId);
      if(b&&state.console.channels[b.targetId])dispatch('channel.select',{targetId:b.targetId,expectedRevision:state.revision});
    });
    solo.addEventListener('click',()=>{
      const b=surfaceBaseBinding(store.getState(),controlId);
      if(b)soloMonitor.toggle(b.targetId);
    });
    mute.addEventListener('click',()=>{
      const state=store.getState(),b=getControlBinding(state,controlId);
      if(!b)return;
      const parameterId=b.parameterId==='send.levelDb'?'send.muted':b.parameterId==='dca.faderDb'?'dca.muted':'channel.muted';
      const p=selectParameter(state,b.targetId,parameterId);
      if(p)dispatch('parameter.set',{targetId:p.targetId,parameterId,value:!p.value,expectedRevision:p.revision});
    });
    assign.addEventListener('click',()=>{
      const state=store.getState(),b=surfaceBaseBinding(state,controlId);
      const p=b&&selectParameter(state,b.targetId,'channel.mainAssign');
      if(p)dispatch('parameter.set',{targetId:p.targetId,parameterId:p.parameterId,value:!p.value,expectedRevision:p.revision});
    });
  }
  for(const [side,n] of [['left',16],['right',8]])for(let i=1;i<=n;i++)createStrip(side+':'+pad(i),$(side+'-strips'));
  createStrip('main',$('main-strip'),true);
  const clearSolo=$('clear-solo');
  clearSolo.addEventListener('click',()=>soloMonitor.clear());
  function renderSolo(state){
    const active=new Set(soloMonitor.getEffectiveIds(state));
    for(const s of strips){
      s.solo.disabled=!Object.hasOwn(state.console.channels,s.baseId);
      pressed(s.solo,active.has(s.baseId));
      s.solo.setAttribute('aria-label','SOLO '+(labels.get(s.baseId)??'—'));
      s.solo.title='AFL · после обработки и фейдера';
    }
    clearSolo.disabled=active.size===0;
    pressed(clearSolo,active.size>0);
    clearSolo.textContent='CLEAR SOLO'+(active.size?' · '+active.size:'');
  }
  soloMonitor.subscribe(()=>renderSolo(store.getState()));
  function update(state){
    for(const s of strips){
      const b=getControlBinding(state,s.controlId),base=surfaceBaseBinding(state,s.controlId),id=base?.targetId;
      if(s.baseId!==id)for(const m of s.meters)meterValue(m,null);
      s.baseId=id;s.binding=b;
      const channel=id&&state.console.channels[id],source=channel?resolveChannelSource(state,id):null;
      const label=labels.get(id)??'—',instrument=source?sourceLabels.get(source.sourceId):null;
      const pair=linkedPair(state,id);
      s.number.textContent=label+(pair?' · '+stereoSide(id):'');s.root.dataset.linked=String(!!pair);
      s.number.title=pair?'Stereo Link '+pair.map(x=>labels.get(x)).join(' / '):label;
      const isSend=b?.parameterId==='send.levelDb';
      const sendInfo=isSend?state.console.sends[b.targetId]:null,subgroup=isSubgroupSend(sendInfo),subLevel=subgroup?effectiveSendDb(sendInfo):null;
      const context=sendInfo?(s.controlId.startsWith('left:')?'→ '+(labels.get(sendInfo.destinationId)??sendInfo.destinationId):(labels.get(sendInfo.sourceId)??sendInfo.sourceId)+' →'):null;
      s.name.textContent=context??instrument??(source?shortSource(source.sourceId):id?.startsWith('dca:')?'Группа':s.master?'Stereo':'—');
      s.name.title=s.name.textContent;s.root.dataset.send=String(!!isSend);
      s.root.dataset.kind=s.master?'main':channel?.type??(id?.startsWith('dca:')?'dca':'empty');
      s.root.dataset.selected=String(id===state.session.selectedChannelId);
      s.slider.disabled=!b||!!subgroup;
      s.slider.value=String(b?dbToPosition(subgroup?subLevel:b.value):0);
      s.read.textContent=subgroup?(subLevel===0?'0 dB SUB':'SUB OFF'):b?displayDb(b.value)+' dB':'—';
      s.slider.setAttribute('aria-label',label+' '+(isSend?'посыл':'фейдер'));
      s.slider.setAttribute('aria-valuetext',subgroup?(subLevel===0?'Subgroup unity 0 dB':'Subgroup not assigned'):b?displayDb(b.value)+' dB':'Недоступен');
      s.select.disabled=!channel;pressed(s.select,id===state.session.selectedChannelId);s.select.setAttribute('aria-label','SELECT '+label);
      const muteId=isSend?'send.muted':b?.parameterId==='dca.faderDb'?'dca.muted':'channel.muted';
      const muteParam=b&&selectParameter(state,b.targetId,muteId);
      const effective=channel&&!isSend?selectEffectiveMute(state,id):null;
      s.mute.disabled=!muteParam;pressed(s.mute,muteParam?.value);s.mute.textContent=isSend?'SEND MUTE':'MUTE';s.mute.setAttribute('aria-label',(isSend?'Send Mute ':'Mute ')+label);
      s.mute.dataset.effective=String(!!effective?.muted&&!muteParam?.value);
      s.mute.title=effective?.reasons?.length?'Mute: '+effective.reasons.join(', '):isSend?'Mute посыла':'Mute канала или группы';
      const lr=base&&selectParameter(state,id,'channel.mainAssign');
      s.assign.disabled=!lr;pressed(s.assign,lr?.value);s.assign.setAttribute('aria-label',label+' Main LR');
      if(s.master)s.assign.textContent='STEREO';
      for(const m of s.meters)m.shell.hidden=!channel;
    }
    renderSolo(state);
  }
  function renderMeters(telemetry){
    if(telemetry?.reason==='settling'){
      for(const s of strips)for(const m of s.meters){m.shell.dataset.active='false';m.shell.setAttribute('aria-valuetext','Ожидание нового измерения');}
      return;
    }
    for(const s of strips){
      const ids=s.master?['L','R'].map(c=>surfaceMeterId('main:LR',c)):[surfaceMeterId(s.baseId)];
      s.meters.forEach((m,i)=>meterValue(m,telemetry?.valid?telemetry.taps?.[ids[i]]:null));
    }
  }
  const pan=$('surface-pan'),panValue=$('surface-pan-value'),lr=$('surface-selected-name');
  function renderSelected(state){
    const id=state.session.selectedChannelId,p=selectParameter(state,id,'channel.pan');
    const pair=linkedPair(state,id);
    $('surface-pan-mode').textContent=pair?'BAL':'PAN';pan.setAttribute('aria-label',pair?'Stereo Balance':'Pan');
    lr.textContent=pair?pair.map(x=>labels.get(x)).join(' / '):(labels.get(id)??id);pan.disabled=!p;pan.value=String(p?.value??0);
    const value=p?.value??0;panValue.textContent=!p?'—':value===0?'C':(value<0?'L ':'R ')+Math.round(Math.abs(value)*100);
  }
  pan.addEventListener('input',()=>{
    const s=store.getState(),p=selectParameter(s,s.session.selectedChannelId,'channel.pan');
    if(p)dispatch('parameter.set',{targetId:p.targetId,parameterId:p.parameterId,value:Number(pan.value),expectedRevision:p.revision});
  });
  store.subscribe(state=>{update(state);renderSelected(state);});
  update(store.getState());renderSelected(store.getState());
  function setSourceTracks(tracks){
    if(tracks===sourceTracks)return;
    sourceTracks=tracks;sourceLabels=new Map((tracks??[]).map(t=>[t.port,t.label]));update(store.getState());
  }
  return Object.freeze({setSourceTracks,setDemoMode(active){setSourceTracks(active?DEMO_TRACKS:null);},renderMeters});
}
