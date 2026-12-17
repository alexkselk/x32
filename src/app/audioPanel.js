import { CHANNELS } from '../core/registry/entities.js';
import { runProcessingOfflineChecks } from '../audio/engine/processingOffline.js';
import { runSoundcheckOfflineChecks } from '../audio/engine/soundcheckOffline.js';
import { DEMO_TRACKS } from '../audio/sources/virtualSources.js';
import { readMultitrack } from '../audio/sources/multitrack.js';
import { prepareDemoMix,undoDemoMix } from '../audio/sources/demoPreset.js';
import { serializeState } from '../core/state/serialization.js';
import { linkedPair } from '../core/routing/stereo.js';
import { inputPorts } from '../core/routing/model.js';
import { LISTEN_TARGETS } from '../audio/engine/routingPlan.js';
import { createRoutingAudioEngine, isAudioSupported, runRoutingOfflineChecks, TAP_IDS, DEFAULT_LISTEN_LEVEL, MAX_LISTEN_GAIN } from '../audio/index.js';

const meterKeys = ['input','channel','main','output'];
const statusNames = { idle:'Не запущен', starting:'Запуск…', running:'Аудиограф запущен',
  suspended:'Приостановлен', stopped:'Остановлен', fault:'Ошибка аудио' };
const formatDb = value => value === -Infinity ? '−∞' : value.toFixed(1);

export function mountAudioPanel(store,surface,processing,{engine=createRoutingAudioEngine({store}),audioSupported=isAudioSupported,soloMonitor=null}={}) {
  const $ = id => document.getElementById(id);
  for(const [id,items,initial] of [['test-port',inputPorts,'port:local-in:01'],['listen-target',LISTEN_TARGETS,'main:LR']]){
    for(const value of items){const option=document.createElement('option');option.value=value;option.textContent=id==='listen-target'?(CHANNELS.find(c=>c.id===value)?.label??value.replace('port:','')):value;$(id).append(option);}
    $(id).value=initial;
    $(id).addEventListener('change',()=>{engine.configure({[id==='test-port'?'testPort':'listenTarget']:$(id).value});refresh();});
  }
  const sourceModes=[['sine','Синус 1 кГц'],['white','Белый шум'],['pink','Розовый шум'],['demo','Демо-группа · Local 1–16'],['jazz','All The Gin Is Gone · локальный мультитрек']];
  for(const [value,name] of sourceModes){const o=document.createElement('option');o.value=value;o.textContent=name;$('source-mode').append(o);}
  $('source-mode').value='sine';
  let frame = null, lastRead = 0, offlineBusy = false, starterChanges=null, loadingMultitrack=false;
  const jazzFile=$('audio-jazz-file'),jazzStatus=$('jazz-status');
  const getJazzTracks=()=>engine.getMultitrackTracks?.()??null;
  const chooseJazz=()=>{if(!loadingMultitrack)jazzFile.click?.();};
  $('source-mode').addEventListener('change',()=>{
    const sourceMode=$('source-mode').value;
    if(sourceMode==='jazz'&&!getJazzTracks()){chooseJazz();$('source-mode').value=engine.getRoutingOptions().sourceMode;}
    else if(!engine.configure({sourceMode}))$('source-mode').value=engine.getRoutingOptions().sourceMode;
    refresh();
  });
  $('audio-jazz-load').addEventListener('click',chooseJazz);
  jazzFile.addEventListener('change',async()=>{
    if(loadingMultitrack||!jazzFile.files?.length)return;
    const files=Array.from(jazzFile.files),full=$('jazz-import-length').value==='full';jazzFile.value='';loadingMultitrack=true;
    jazzStatus.textContent='Читаю и проверяю синхронные дорожки…';refresh();
    try{
      const bank=await readMultitrack(files,{full,onProgress:({index,total,name})=>{jazzStatus.textContent='Читаю дорожку '+index+'/'+total+': '+name;}});
      if(!engine.installMultitrack(bank))throw new Error('Не удалось подключить мультитрек');
      $('source-mode').value='jazz';
      jazzStatus.textContent=bank.fileCount+' WAV · '+bank.tracks.length+' входов · петля '+bank.loopSeconds.toFixed(1)+' с. Нажмите ▶ All The Gin Is Gone. Микс не изменён.';
      $('jazz-track-summary').textContent='Карта '+bank.tracks.length+' входов Local';
      const items=bank.tracks.map((t,i)=>{const li=document.createElement('li');li.textContent='Local '+String(i+1).padStart(2,'0')+' · '+t.label;li.title=t.file;return li;});
      $('jazz-track-list').replaceChildren(...items);$('jazz-track-details').hidden=false;
    }catch(error){jazzStatus.textContent='Не удалось загрузить: '+error.message;}
    finally{loadingMultitrack=false;refresh();}
  });
  $('audio-jazz').addEventListener('click',()=>{
    if(loadingMultitrack||offlineBusy||!audioSupported())return;
    if(!getJazzTracks()){chooseJazz();return;}
    if(!engine.configure({sourceMode:'jazz'})){jazzStatus.textContent='Не удалось подключить мультитрек';refresh();return;}
    $('source-mode').value='jazz';
    jazzStatus.textContent='All The Gin Is Gone · воспроизведение Local '+getJazzTracks().length+' входов. Микс не изменён.';
    const starting=engine.start();refresh();startPolling();void starting.then(()=>{refresh();startPolling();});
  });
  function updateListenLabels(s){
    for(const option of Array.from($('listen-target').children)){
      const pair=linkedPair(s,option.value);
      const label=id=>CHANNELS.find(c=>c.id===id)?.label??id.replace('port:','');
      option.textContent=pair?pair.map(label).join(' / ')+' · Stereo':label(option.value);
    }
  }
  const refresh = () => {
    const telemetry = engine.readTelemetry({spectrum:processing?.wantsSpectrum?.()===true});
    if(soloMonitor){
      const count=soloMonitor.getEffectiveIds().length,indicator=$('monitor-solo-indicator');
      indicator.hidden=!count;indicator.textContent=count?'SOLO AFL · '+count:'';
    }
    $('audio-state').textContent = statusNames[telemetry.status] ?? telemetry.status;
    $('audio-state').dataset.error = String(telemetry.status === 'fault');
    const gr=telemetry.valid?telemetry.taps?.['monitor:limiter']?.gainReductionDb:null;
    const limiter=$('audio-limiter');
    limiter.textContent=Number.isFinite(gr)?'LIMITER '+(gr>.05?'−'+gr.toFixed(1):'0.0')+' dB':'LIMITER —';
    limiter.dataset.active=String(Number.isFinite(gr)&&gr>.1);
    $('audio-start').disabled = offlineBusy || !audioSupported() || ['running','starting'].includes(telemetry.status);
    $('audio-offline-test').disabled = offlineBusy || ['starting','running','suspended'].includes(telemetry.status);
    $('audio-demo').disabled=loadingMultitrack||offlineBusy||!audioSupported()||telemetry.status==='starting';
    $('audio-jazz').disabled=loadingMultitrack||offlineBusy||!audioSupported()||telemetry.status==='starting';
    $('audio-jazz-load').disabled=loadingMultitrack||offlineBusy||!audioSupported()||telemetry.status==='starting';
    $('source-mode').disabled=loadingMultitrack;
    $('jazz-import-length').disabled=loadingMultitrack;
    $('audio-demo-mix').disabled=offlineBusy||telemetry.status==='starting';
    $('audio-restore').disabled=!starterChanges||offlineBusy||telemetry.status==='starting';
    const mode=engine.getRoutingOptions().sourceMode;
    $('test-port').disabled=['demo','jazz'].includes(mode);
    if(surface?.setSourceTracks)surface.setSourceTracks(mode==='demo'?DEMO_TRACKS:mode==='jazz'?getJazzTracks():null);
    else surface?.setDemoMode(mode==='demo');
    surface?.renderMeters(telemetry);
    processing?.renderMeters(telemetry);
    $('audio-stop').disabled = !['starting','running','suspended'].includes(telemetry.status);
    for (const key of meterKeys) {
      const reading = telemetry.valid ? telemetry.taps[TAP_IDS[key]] : null;
      const meter = $('meter-'+key), display = $('reading-'+key);
      if (!reading) {
        meter.value = 0; meter.dataset.clipped = 'false';
        meter.removeAttribute?.('aria-valuetext');
        display.textContent = 'Нет измерения';
      } else {
        meter.value = Math.min(1,reading.peak);
        meter.dataset.clipped = String(reading.clipped);
        meter.setAttribute('aria-valuetext',`Peak ${formatDb(reading.peakDbfs)} dBFS`);
        display.textContent = `Peak ${formatDb(reading.peakDbfs)} dBFS\nRMS ${formatDb(reading.rmsDbfs)} dBFS${reading.clipped?' · CLIP':''}`;
      }
    }
    const selected=store.getState().session.selectedChannelId;
    $('meter-label-input').textContent=selected+' · Pre EQ'+(selected==='main:LR'?' L':'');
    $('meter-label-channel').textContent=selected+' · Post'+(selected==='main:LR'?' L':'');
    const patchWarning='';
    $('audio-telemetry').textContent = telemetry.error
      ? telemetry.error
      : telemetry.valid
        ? `${telemetry.sampleRate} Гц · применённая ревизия ${telemetry.appliedRevision} · виртуальный граф${patchWarning}`
        : `${telemetry.reason==='settling'?'Параметры применяются, окно измерения ещё заполняется.':'Нет действительных измерений.'}${patchWarning}`;
  };
  function animate(time) {
    frame = null;
    if (time-lastRead >= 80) { refresh();lastRead=time; }
    if (['running','starting','suspended'].includes(engine.getStatus().status)) startPolling();
  }
  function startPolling() {
    if (frame === null && typeof globalThis.requestAnimationFrame === 'function')
      frame = globalThis.requestAnimationFrame(animate);
  }
  function showListen(value){
    const percent=Math.round(value*100),gain=MAX_LISTEN_GAIN*value,db=gain===0?-Infinity:20*Math.log10(gain);
    const label=(db===-Infinity?'−∞':(db>0?'+':'')+db.toFixed(1))+' dB';
    $('audio-volume').value=String(percent);$('audio-volume-value').textContent=label;
    $('audio-volume').setAttribute('aria-valuetext',percent+'% · '+label);
  }
  function setListen(value){
    const accepted=engine.setListeningLevel(value);if(accepted)showListen(value);return accepted;
  }
  $('audio-demo').addEventListener('click',()=>{
    if(offlineBusy||!audioSupported()||engine.getStatus().status==='starting')return;
    // Source/transport only. Never dispatch a console command here.
    if(!engine.configure({sourceMode:'demo'})){
      $('demo-status').textContent='Не удалось переключить источник. Проверьте состояние аудио.';refresh();return;
    }
    $('source-mode').value='demo';
    $('demo-status').textContent='Демо на Local 1–16. Микс не изменён. Если фейдеры закрыты, поднимите их вручную или нажмите «Стартовый микс».';
    const starting=engine.start();refresh();startPolling();void starting.then(()=>{refresh();startPolling();});
  });
  $('audio-demo-mix').addEventListener('click',()=>{
    if(offlineBusy||engine.getStatus().status==='starting')return;
    const current=store.getState(),{state,changes}=prepareDemoMix(current,engine.getRoutingOptions().sourceMode==='jazz'?getJazzTracks()??DEMO_TRACKS:DEMO_TRACKS);
    if(!changes.length){$('demo-status').textContent='Стартовые уровни уже установлены.';return;}
    const result=store.dispatch({type:'project.restore',actor:'user',json:serializeState(state),expectedRevision:current.revision});
    if(!result.ok){$('demo-status').textContent='Не удалось подготовить микс: '+result.error.code;refresh();return;}
    starterChanges=changes;
    $('demo-status').textContent='Установлены уровни, Pan, Mute и LR Assign для входов активного мультитрека и мастер Main LR. Routing, EQ, Gate, Compressor, FX и посылы сохранены.';
    refresh();
  });
  $('audio-restore').addEventListener('click',()=>{
    if(!starterChanges||offlineBusy||engine.getStatus().status==='starting')return;
    const current=store.getState(),state=undoDemoMix(current,starterChanges);
    const result=store.dispatch({type:'project.restore',actor:'user',json:serializeState(state),expectedRevision:current.revision});
    if(!result.ok){$('demo-status').textContent='Не удалось отменить стартовый микс: '+result.error.code;refresh();return;}
    starterChanges=null;
    $('demo-status').textContent='Отменены только настройки стартового микса, не изменённые после его загрузки.';
    refresh();
  });
  $('audio-prepare').addEventListener('click',()=>{
    // Explicit, visible setup action. No auto-modification on audio start.
    for (const [targetId,parameterId,value] of [
      ['in:01','channel.faderDb',0], ['in:01','channel.muted',false], ['in:01','channel.mainAssign',true],
      ['main:LR','channel.faderDb',0], ['main:LR','channel.muted',false],
    ]) store.dispatch({type:'parameter.set',actor:'user',targetId,parameterId,value});
    refresh();
  });
  $('audio-start').addEventListener('click',async()=>{
    const starting = engine.start(); // resume() must remain inside this direct gesture
    refresh();startPolling();
    await starting;refresh();startPolling();
  });
  $('audio-stop').addEventListener('click',async()=>{const stopping=engine.stop();refresh();await stopping;refresh();});
  showListen(DEFAULT_LISTEN_LEVEL);
  $('audio-volume').addEventListener('input',()=>{
    const level=Number($('audio-volume').value)/100;
    setListen(level);
    refresh();
  });
  $('audio-offline-test').addEventListener('click',async()=>{
    if(offlineBusy || ['starting','running','suspended'].includes(engine.getStatus().status))return;
    offlineBusy=true;refresh();
    $('audio-offline-result').textContent='Рендеринг тестовых сигналов без физического вывода…';
    $('audio-offline-details').replaceChildren();
    try {
      const report=await runRoutingOfflineChecks();
      if(report.available){const extra=await runSoundcheckOfflineChecks();report.results.push(...extra.results);const processing=await runProcessingOfflineChecks();report.results.push(...processing.results);}
      if(!report.available){$('audio-offline-result').textContent='OfflineAudioContext недоступен.';return;}
      const passed=report.results.filter(x=>x.passed).length;
      $('audio-offline-result').textContent=`${passed}/${report.results.length} PCM-проверок пройдено.`;
      for(const row of report.results){
        const li=document.createElement('li');li.textContent=`${row.id}: ${row.passed?'PASS':'FAIL'}${row.error?' — '+row.error:''}`;$('audio-offline-details').append(li);
      }
    } catch { $('audio-offline-result').textContent='Не удалось выполнить offline-проверку.'; }
    finally { offlineBusy=false;refresh(); }
  });
  // Stop instead of unexpectedly resuming sound when the user leaves/reopens the tab.
  document.addEventListener?.('visibilitychange',()=>{
    if(document.hidden){void engine.stop();refresh();}
  });
  globalThis.addEventListener?.('pagehide',()=>{void engine.stop();});
  store.subscribe(s=>{updateListenLabels(s);refresh();});
  soloMonitor?.subscribe(ids=>{engine.configure({soloIds:ids});refresh();});
  updateListenLabels(store.getState());refresh();
  return engine;
}
