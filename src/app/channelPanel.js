import { mountFxPanel } from './fxPanel.js';
import { mountSendsPanel } from './sendsPanel.js';
import { dbToPosition,positionToDb,FADER_MAX,displayDb } from './faderScale.js';
import { selectParameter } from '../core/selectors/bindings.js';
import { resolveChannelSource, configuredSendMode } from '../core/routing/model.js';
import { stereoPair, stereoSide, linkedPair } from '../core/routing/stereo.js';
import { CHANNELS } from '../core/registry/entities.js';
import { findParameter } from '../core/registry/parameters.js';
import { readBands } from '../audio/dsp/channelDSP.js';
import { mountEqGraph } from './eqGraph.js';
import { mountDynamicsGraph } from './dynamicsGraph.js';
import { TAP_IDS } from '../audio/engine/testPath.js';

const el=(tag,cls,text)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(text!==undefined)n.textContent=text;return n;};
const format=(v,unit='')=>v===-Infinity?'−∞ '+unit:typeof v==='number'?Number(v.toFixed(1))+(unit?' '+unit:''):String(v);
const types={'low-cut':'Low Cut','low-shelf':'Low Shelf','peak':'PEQ','veq':'VEQ','high-shelf':'High Shelf','high-cut':'High Cut',gate:'Gate',ducker:'Ducker',exp2:'Expander 2:1',exp3:'Expander 3:1',exp4:'Expander 4:1',compressor:'Compressor',expander:'Expander',rms:'RMS',log:'Log',linear:'Linear','pre-eq':'Pre EQ','post-eq':'Post EQ'};
export function mountChannelPanel(store){
  const $=id=>document.getElementById(id);
  const title=$('processing-selected'),inputLevel=$('processing-input-level'),inputBar=$('processing-input-bar');
  const controls=[],tabs=[],pages={};let current='home',band=0,graphSelection=0,selected=null;
  const state=()=>store.getState(),channel=s=>s.console.channels[s.session.selectedChannelId];
  const bind=(s,id,physical=false)=>{
    const target=physical?resolveChannelSource(s,s.session.selectedChannelId)?.sourceId:s.session.selectedChannelId;
    if(physical&&channel(s).type!=='input')return null;
    return target?selectParameter(s,target,id):null;
  };
  function add(host,label,getId,{physical=false,scale='linear',enabled=null,optionNames=null}={}){
    const definition=findParameter(typeof getId==='string'?getId:getId());
    const wrap=el('label','process-control'),name=el('span','process-label',label);
    const value=el('output','process-value');let ctl;
    const type=definition.valueType;
    if(type==='boolean'){
      ctl=el('button','process-toggle',label);ctl.type='button';ctl.setAttribute('aria-label',label);
      wrap.className='process-control process-switch';wrap.append(ctl);
    }else if(type==='enum'){
      ctl=el('select','process-select');for(const opt of definition.values){const option=el('option','',optionNames?.[opt]??types[opt]??opt);option.value=opt;ctl.append(option);}
      wrap.append(name,ctl);
    }else{
      ctl=el('input','process-slider');ctl.type='range';ctl.min=String(scale==='log'||scale==='fader'?0:definition.range[0]);ctl.max=String(scale==='fader'?FADER_MAX:scale==='log'?1000:definition.range[1]);ctl.step=String(scale==='log'||scale==='fader'?1:definition.step??.1);
      wrap.append(name,value,ctl);
    }
    const pid=()=>typeof getId==='string'?getId:getId();
    const get=s=>bind(s,pid(),physical);
    const active=(s,b)=>!!b&&(!enabled||enabled(s));
    const encode=(v,d)=>scale==='fader'?dbToPosition(v):scale==='log'?Math.round(1000*Math.log(v/d.range[0])/Math.log(d.range[1]/d.range[0])):v;
    const decode=(v,d)=>scale==='fader'?positionToDb(v):scale==='log'?Math.max(d.range[0],Math.min(d.range[1],Number((Math.round(d.range[0]*(d.range[1]/d.range[0])**(v/1000)/(d.step??1))*(d.step??1)).toFixed(4)))):v;
    let gesture=null;
    ctl.setAttribute('aria-label',label);ctl.id='proc-'+(typeof getId==='string'?getId.replaceAll('.','-'):label.toLowerCase().replaceAll(' ','-'));
    const draw=s=>{
      const b=get(s);ctl.disabled=!active(s,b);wrap.dataset.unavailable=String(ctl.disabled);
      if(type==='boolean'){ctl.setAttribute('aria-pressed',String(b?.value===true));ctl.textContent=label+(b?.value?' ON':' OFF');}
      else if(type==='enum')ctl.value=b?.value??'';
      else{
        ctl.value=String(b?encode(b.value,b.definition):ctl.min);
        value.textContent=b?(scale==='fader'?displayDb(b.value)+' dB':format(b.value,b.definition.unit)):'—';
        ctl.setAttribute('aria-valuetext',value.textContent);
      }
    };
    const change=()=>{
      const s=state(),b=get(s);
      if(!active(s,b)||gesture?.blocked||(gesture&&(gesture.target!==b.targetId||gesture.parameter!==b.parameterId||gesture.revision!==b.revision))){if(gesture)gesture={blocked:true};draw(s);return;}
      const v=type==='boolean'?!b.value:type==='enum'?ctl.value:decode(Number(ctl.value),b.definition);
      const r=store.dispatch({type:'parameter.set',actor:'user',targetId:b.targetId,parameterId:b.parameterId,value:v,expectedRevision:b.revision});
      if(gesture){if(r.ok)gesture.revision=r.revision;else gesture={blocked:true};}
    };
    ctl.addEventListener(type==='boolean'?'click':type==='enum'?'change':'input',change);
    if(type==='number'){
      ctl.addEventListener('pointerdown',()=>{const b=get(state());gesture=b?{target:b.targetId,parameter:b.parameterId,revision:b.revision}:null;});
      for(const event of ['pointerup','pointercancel','lostpointercapture','blur'])ctl.addEventListener(event,()=>{gesture=null;});
    }
    controls.push({draw,ctl});host.append(wrap);return ctl;
  }
  for(const [id,label,enabledParam] of [['home','HOME',''],['preamp','CONFIG','channel.hpfEnabled'],['gate','GATE','gate.enabled'],['dynamics','DYNAMICS','dynamics.enabled'],['eq','EQ','eq.enabled'],['sends','SENDS',''],['main','MAIN','channel.monoAssign'],['fx','FX RACK','']]){
    const button=el('button','process-tab',label);button.type='button';button.addEventListener('click',()=>{current=id;render(state());});
    $('processing-tabs').append(button);tabs.push({id,button,enabledParam});
    const page=el('div','process-page');page.hidden=id!==current;pages[id]=page;$('processing-pages').append(page);
  }
  const sends=mountSendsPanel(store,pages.sends);
  const fx=mountFxPanel(store,pages.fx);
  const mainGrid=el('div','process-grid');
  add(mainGrid,'Main LR','channel.mainAssign');add(mainGrid,'Main C/M','channel.monoAssign');add(mainGrid,'Mono Level','channel.monoLevelDb',{scale:'fader'});
  add(mainGrid,'Matrix Ø','channel.matrixPolarityInverted');
  pages.main.append(mainGrid);
  const labels={'pre-eq':'Pre EQ','post-eq':'Post EQ','pre-fader':'Pre Fader','post-fader':'Post Fader',subgroup:'Subgroup'};
  const homeGrid=el('div','home-overview'),homeCards={};
  const go=id=>{current=id;render(state());};
  for(const [id,label] of [['preamp','CONFIG'],['gate','GATE'],['dynamics','DYNAMICS'],['eq','EQ'],['sends','SENDS'],['main','MAIN']]){
    const card=el('button','home-card'),heading=el('strong','',label),detail=el('span','');
    card.type='button';card.append(heading,detail);card.addEventListener('click',()=>go(id));homeGrid.append(card);
    homeCards[id]={card,heading,detail};
  }
  pages.home.append(homeGrid);
  const pre=pages.preamp;
  const destinationBox=el('section','destination-config');
  const destinationTitle=el('strong','destination-title','Bus Send Configuration'),destinationStatus=el('span','destination-status');
  const destinationModes=el('div','destination-modes'),destinationHint=el('p','process-source'),destinationMessage=el('p','process-source');
  destinationMessage.setAttribute('role','status');
  let configurationTarget=null;
  const modeButtons=Object.entries(labels).map(([value,label])=>{
    const button=el('button','process-band',label);button.type='button';button.addEventListener('click',()=>{
      const s=state(),id=s.session.selectedChannelId;
      const result=store.dispatch({type:'destination.configureSends',actor:'user',targetId:id,value,expectedRevision:s.revision});
      destinationMessage.textContent=result.ok?'Настройка применена; уровни и Mute сохранены.':result.error.message;
    });destinationModes.append(button);return {value,button};
  });
  const titleRow=el('div','destination-header');titleRow.append(destinationTitle,destinationStatus);
  destinationBox.append(titleRow,destinationModes,destinationHint,destinationMessage);pre.append(destinationBox);
  const linkRows=[];
  function linkControl(host){
    const row=el('div','stereo-link-row'),button=el('button','process-toggle','LINK'),detail=el('span','link-detail'),message=el('span','link-result');
    button.type='button';button.setAttribute('aria-label','Stereo Link');message.setAttribute('role','status');
    row.append(button,detail,message);host.append(row);
    button.addEventListener('click',()=>{
      const s=state(),ch=channel(s);
      const result=store.dispatch({type:'parameter.set',actor:'user',targetId:ch.id,parameterId:'channel.stereoLinked',value:!ch.parameters['channel.stereoLinked'],expectedRevision:s.revision});
      message.textContent=result.ok?'':result.error.message;
    });
    linkRows.push({row,button,detail,message,last:null});
  }
  linkControl(pages.home);linkControl(pre);
  function configSummary(s,ch){
    const incoming=Object.values(s.console.sends).filter(send=>send.destinationId===ch.id);
    const counts=new Map();
    for(const send of incoming){const mode=configuredSendMode(send);counts.set(mode,(counts.get(mode)??0)+1);}
    const mode=counts.size===1?[...counts.keys()][0]:null;
    return {mode,text:mode?labels[mode]:[...counts].map(([key,n])=>labels[key]+' '+n).join(' · ')};
  }
  function drawHome(s,ch,src){
    const p=ch.parameters,output=['bus','matrix'].includes(ch.type),config=output?configSummary(s,ch):null;
    const pair=stereoPair(ch.id),active=!!linkedPair(s,ch.id);
    for(const l of linkRows){
      l.row.hidden=!pair;
      if(pair){
        const name=x=>CHANNELS.find(c=>c.id===x)?.label??x;
        l.button.disabled=false;l.button.setAttribute('aria-pressed',String(active));l.button.textContent='LINK '+(active?'ON':'OFF');
        l.detail.textContent=name(pair[0])+' / '+name(pair[1])+(active?' · Stereo '+stereoSide(ch.id):' · настройки выбранного → сосед');
        if(l.last!==ch.id){l.message.textContent='';l.last=ch.id;}
      }else l.button.disabled=true;
    }
    homeCards.preamp.detail.textContent=config?config.text:src?src.sourceId.replace('port:',''):'Настройки канала';
    homeCards.gate.detail.textContent=ch.type==='input'?(p['gate.enabled']?'ON':'OFF'):'Недоступно';
    homeCards.dynamics.detail.textContent=ch.type==='input'?(p['dynamics.enabled']?'ON':'OFF'):'Недоступно';
    homeCards.gate.card.disabled=homeCards.dynamics.card.disabled=ch.type!=='input';
    homeCards.eq.detail.textContent=p['eq.enabled']?'ON':'OFF';
    homeCards.sends.heading.textContent=ch.type==='matrix'?'FEEDS':'SENDS';
    homeCards.sends.detail.textContent=ch.type==='matrix'?'Bus / Main → Matrix':output||ch.type==='main'?'→ Matrix 1–6':'→ Mix Bus 1–16';
    homeCards.main.detail.textContent=displayDb(p['channel.faderDb'])+' dB'+(p['channel.muted']?' · MUTE':'')+(p['channel.mainAssign']?' · LR':'');
    destinationBox.hidden=!output;
    if(output){
      destinationTitle.textContent=(ch.type==='bus'?'Bus Send Configuration':'Matrix Feed Configuration')+(active?' · Stereo pair':'');
      destinationStatus.textContent=config.text;
      for(const {value,button} of modeButtons){button.hidden=ch.type==='matrix'&&!['pre-fader','post-fader'].includes(value);button.setAttribute('aria-pressed',String(config.mode===value));}
      destinationHint.textContent=ch.type==='bus'?'Меняет tap всех входящих посылов. Отдельные tap регулируются в SENDS. Subgroup: активные посылы становятся назначениями unity; SUB включает/выключает канал. При выходе возвращаются сохранённые уровни.':'Меняет точку отбора всех входящих посылов Bus/Main. Уровни остаются независимыми.';
      if(configurationTarget!==ch.id){destinationMessage.textContent='';configurationTarget=ch.id;}
    }
  }
  const preControls=el('div','process-grid');
  add(preControls,'HA Gain','headAmp.gainDb',{physical:true});add(preControls,'Trim','channel.trimDb');
  add(preControls,'Low Cut Hz','channel.hpfHz',{scale:'log'});
  add(preControls,'Low Cut','channel.hpfEnabled');add(preControls,'Polarity Ø','channel.polarityInverted');add(preControls,'48V (вирт.)','headAmp.phantomEnabled',{physical:true});
  pre.append(preControls);const source=el('p','process-source');pre.append(source);
  const gate=pages.gate,gateControls=el('div','process-grid');
  add(gateControls,'Gate','gate.enabled');add(gateControls,'Mode','gate.mode');add(gateControls,'Threshold','gate.thresholdDb');
  add(gateControls,'Range','gate.rangeDb');add(gateControls,'Attack','gate.attackMs',{scale:'log'});
  // Hold can be zero; linear scale.
  add(gateControls,'Hold','gate.holdMs');add(gateControls,'Release','gate.releaseMs',{scale:'log'});
  const comp=pages.dynamics,compControls=el('div','process-grid');
  for(const [label,id,opts] of [
    ['Dynamics','dynamics.enabled'],['Mode','dynamics.mode'],['Threshold','dynamics.thresholdDb'],['Ratio','dynamics.ratio'],
    ['Attack','dynamics.attackMs',{scale:'log'}],['Hold','dynamics.holdMs'],['Release','dynamics.releaseMs',{scale:'log'}],
    ['Makeup','dynamics.makeupDb'],['Mix','dynamics.mix'],['Knee','dynamics.kneeDb'],['Detector','dynamics.detector',{optionNames:{peak:'Peak',rms:'RMS'}}],
    ['Envelope','dynamics.envelope'],['Position','dynamics.position']
  ])add(compControls,label,id,opts);
  function grBox(host,label){const box=el('div','process-gr'),txt=el('span','',label),meter=el('meter',''),read=el('output','', '—');meter.min=0;meter.max=60;meter.value=0;meter.setAttribute('aria-label',label);box.append(txt,meter,read);host.append(box);return {meter,read};}
  function transferPanel(host,kind,controls,label){
    const layout=el('div','process-transfer-layout'),plot=el('div','process-transfer-plot');
    const canvas=el('canvas','process-transfer-graph'),status=el('span','transfer-status'),caption=el('div','transfer-caption');
    canvas.width=380;canvas.height=260;canvas.setAttribute('role','img');
    canvas.setAttribute('aria-label',label+' — характеристика вход / выход, dBFS');
    caption.append(el('span','transfer-reference','1:1 · статическая характеристика'),status);
    plot.append(canvas,caption);
    const side=el('div','process-transfer-controls');side.append(controls);
    const meter=grBox(side,label+' reduction');meter.meter.max=80;
    layout.append(plot,side);host.append(layout);
    return {meter,graph:mountDynamicsGraph(canvas,status,kind,{store,visible:()=>current===kind})};
  }
  const gateTransfer=transferPanel(gate,'gate',gateControls,'Gate');
  const compTransfer=transferPanel(comp,'dynamics',compControls,'Dynamics');
  const grGate=gateTransfer.meter,grComp=compTransfer.meter;
  const eq=pages.eq,eqLayout=el('div','process-eq-layout'),graph=el('canvas','process-eq-graph');graph.width=900;graph.height=260;graph.setAttribute('role','img');graph.setAttribute('aria-label','Интерактивная АЧХ EQ и спектр RTA');
  const eqSide=el('div','process-eq-side'),eqButtons=el('div','process-band-buttons'),bandButtons=[];
  for(let i=0;i<6;i++){const btn=el('button','process-band',String(i+1));btn.type='button';btn.addEventListener('click',()=>{band=i;graphSelection=i;render(state());});eqButtons.append(btn);bandButtons.push(btn);}
  const eqControls=el('div','process-grid eq-controls'),bp=key=>()=>`eq.${band+1}.${key}`;
  add(eqControls,'EQ','eq.enabled');add(eqControls,'Filter',bp('type'));add(eqControls,'Frequency',bp('frequencyHz'),{scale:'log'});
  const selectedType=s=>channel(s).parameters[bp('type')()];
  add(eqControls,'Gain',bp('gainDb'),{enabled:s=>!['low-cut','high-cut'].includes(selectedType(s))});
  add(eqControls,'Q',bp('q'),{enabled:s=>['peak','veq'].includes(selectedType(s))});
  const lcToggle=add(eqControls,'Low Cut','channel.hpfEnabled');lcToggle.id='eq-low-cut-switch';
  const lcHz=add(eqControls,'Low Cut Hz','channel.hpfHz',{scale:'log'});lcHz.id='eq-low-cut-hz';
  const plotBox=el('div','eq-plot-box'),legend=el('div','eq-legend'),rtaButton=el('button','process-band','RTA ON'),rtaStatus=el('span','eq-rta-status');
  rtaButton.type='button';rtaButton.setAttribute('aria-pressed','true');
  legend.append(rtaButton,rtaStatus,el('span','eq-lowcut-legend','LC · Low Cut'));
  const help=el('p','process-source','Точки: ↔ частота, ↕ gain; колесо / два пальца — Q (PEQ / VEQ). LC и Cut — только частота.');
  plotBox.append(graph,legend,help);
  eqSide.append(eqButtons,eqControls);eqLayout.append(plotBox,eqSide);eq.append(eqLayout);
  const eqGraph=mountEqGraph(graph,{store,visible:()=>current==='eq',getBand:()=>graphSelection,selectBand:index=>{
    graphSelection=index;if(index!=='hpf')band=index;render(state());
  },status:rtaStatus});
  let rtaOn=true;
  rtaButton.addEventListener('click',()=>{rtaOn=!rtaOn;rtaButton.textContent='RTA '+(rtaOn?'ON':'OFF');rtaButton.setAttribute('aria-pressed',String(rtaOn));eqGraph.setRta(rtaOn);});
  function render(s){
    const ch=channel(s),p=ch.parameters,src=resolveChannelSource(s,ch.id);
    if(selected!==ch.id){selected=ch.id;graphSelection=band;inputLevel.textContent='—';inputBar.value=-60;for(const m of [grGate,grComp]){m.meter.value=0;m.read.textContent='—';}}
    title.textContent=ch.label+(linkedPair(s,ch.id)?' · '+stereoSide(ch.id)+' LINK':'')+(src?' · '+src.sourceId.replace('port:',''):'');
    source.textContent=ch.type==='input'?(bind(s,'headAmp.gainDb',true)?'Gain — физический виртуальный вход. Trim — только выбранный канал. 48V не подаёт реальное питание.':'Цифровой источник: доступен Trim, физический HA недоступен.'):'Предусилитель, Gate и Compressor доступны входным CH 1–32.';
    drawHome(s,ch,src);
    preControls.hidden=ch.type!=='input';source.hidden=['bus','matrix'].includes(ch.type);
    if(ch.type!=='input'&&['gate','dynamics'].includes(current))current='home';
    for(const t of tabs){if(t.id==='sends')t.button.textContent=ch.type==='matrix'?'FEEDS':'SENDS';t.button.disabled=ch.type!=='input'&&['gate','dynamics'].includes(t.id);t.button.setAttribute('aria-pressed',String(t.id===current));t.button.dataset.on=String(!!p[t.enabledParam]);pages[t.id].hidden=t.id!==current;}
    const bandCount=readBands(p).length;if(band>=bandCount){band=bandCount-1;graphSelection=band;}if(graphSelection==='hpf'&&ch.type!=='input')graphSelection=band;
    bandButtons.forEach((b,i)=>{b.hidden=i>=bandCount;b.setAttribute('aria-pressed',String(i===band));});
    for(const c of controls)c.draw(s);
    lcToggle.disabled=lcHz.disabled=ch.type!=='input';
    eqGraph.draw();gateTransfer.graph.draw();compTransfer.graph.draw();
  }
  store.subscribe(render);render(state());
  return {wantsSpectrum:()=>eqGraph.wantsSpectrum(),renderMeters(telemetry){
    sends.renderMeters(telemetry);fx.renderMeters(telemetry);
    eqGraph.update(telemetry);gateTransfer.graph.update(telemetry);compTransfer.graph.update(telemetry);
    const m=telemetry?.valid?telemetry.taps?.[TAP_IDS.input]:null;
    inputLevel.textContent=m?format(m.peakDbfs,'dBFS'):'—';inputBar.value=m?Math.max(-60,Math.min(0,m.peakDbfs)):-60;
    for(const [meter,kind] of [[grGate,'gate'],[grComp,'dynamics']]){
      const gr=telemetry?.valid?telemetry.taps?.['processing:'+kind]?.gainReductionDb:null;
      meter.meter.value=gr??0;meter.read.textContent=gr==null?'—':format(gr,'dB');
    }
  }};
}
