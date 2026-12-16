import { CHANNELS } from '../core/registry/entities.js';
import { runProcessingOfflineChecks } from '../audio/engine/processingOffline.js';
import { runSoundcheckOfflineChecks } from '../audio/engine/soundcheckOffline.js';
import { createDemoState } from '../audio/sources/demoPreset.js';
import { serializeState } from '../core/state/serialization.js';
import { inputPorts } from '../core/routing/model.js';
import { LISTEN_TARGETS } from '../audio/engine/routingPlan.js';
import { createRoutingAudioEngine, isAudioSupported, runRoutingOfflineChecks, TAP_IDS, DEFAULT_LISTEN_LEVEL } from '../audio/index.js';

const meterKeys = ['input','channel','main','output'];
const statusNames = { idle:'Не запущен', starting:'Запуск…', running:'Аудиограф запущен',
  suspended:'Приостановлен', stopped:'Остановлен', fault:'Ошибка аудио' };
const formatDb = value => value === -Infinity ? '−∞' : value.toFixed(1);

export function mountAudioPanel(store,surface,processing) {
  const $ = id => document.getElementById(id);
  const engine = createRoutingAudioEngine({store});
  for(const [id,items,initial] of [['test-port',inputPorts,'port:local-in:01'],['listen-target',LISTEN_TARGETS,'main:LR']]){
    for(const value of items){const option=document.createElement('option');option.value=value;option.textContent=id==='listen-target'?(CHANNELS.find(c=>c.id===value)?.label??value.replace('port:','')):value;$(id).append(option);}
    $(id).value=initial;
    $(id).addEventListener('change',()=>{engine.configure({[id==='test-port'?'testPort':'listenTarget']:$(id).value});refresh();});
  }
  const sourceModes=[['sine','Синус 1 кГц'],['white','Белый шум'],['pink','Розовый шум'],['demo','Демо-группа · Local 1–16']];
  for(const [value,name] of sourceModes){const o=document.createElement('option');o.value=value;o.textContent=name;$('source-mode').append(o);}
  $('source-mode').value='sine';
  $('source-mode').addEventListener('change',()=>{engine.configure({sourceMode:$('source-mode').value});refresh();});
  let frame = null, lastRead = 0, offlineBusy = false, previousScene=null, listenTouched=false;
  const refresh = () => {
    const telemetry = engine.readTelemetry();
    $('audio-state').textContent = statusNames[telemetry.status] ?? telemetry.status;
    $('audio-state').dataset.error = String(telemetry.status === 'fault');
    $('audio-start').disabled = offlineBusy || !isAudioSupported() || ['running','starting'].includes(telemetry.status);
    $('audio-offline-test').disabled = offlineBusy || ['starting','running','suspended'].includes(telemetry.status);
    $('audio-demo').disabled=offlineBusy||!isAudioSupported()||telemetry.status==='starting';
    $('audio-restore').disabled=!previousScene||offlineBusy||telemetry.status==='starting';
    $('test-port').disabled=engine.getRoutingOptions().sourceMode==='demo';
    surface?.setDemoMode(engine.getRoutingOptions().sourceMode==='demo');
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
  function setListen(value){
    const accepted=engine.setListeningLevel(value);
    if(accepted){$('audio-volume').value=String(Math.round(value*100));$('audio-volume-value').textContent=Math.round(value*100)+'%';}
    return accepted;
  }
  $('audio-demo').addEventListener('click',()=>{
    if(offlineBusy||!isAudioSupported())return;
    if(!previousScene)previousScene={json:serializeState(store.getState()),options:engine.getRoutingOptions(),level:engine.getStatus().listeningLevel};
    void engine.stop(); // detaches immediately; no prior signal can leak into the demo
    const result=store.dispatch({type:'project.restore',actor:'user',json:serializeState(createDemoState()),expectedRevision:store.getState().revision});
    if(!result.ok){$('demo-status').textContent='Не удалось загрузить демо-сцену: '+result.error.code;refresh();return;}
    engine.configure({sourceMode:'demo',listenTarget:'main:LR',testPort:'port:local-in:01'});
    $('source-mode').value='demo';$('listen-target').value='main:LR';$('test-port').value='port:local-in:01';
    if(!listenTouched)setListen(.7);
    $('demo-status').textContent='Демо-сцена загружена: музыкальный луп на 16 независимых входах. Предыдущий микс можно вернуть.';
    const starting=engine.start();refresh();startPolling();void starting.then(()=>{refresh();startPolling();});
  });
  $('audio-restore').addEventListener('click',()=>{
    if(!previousScene)return;
    void engine.stop();const old=previousScene;
    const result=store.dispatch({type:'project.restore',actor:'user',json:old.json,expectedRevision:store.getState().revision});
    if(!result.ok){$('demo-status').textContent='Не удалось восстановить сцену: '+result.error.code;refresh();return;}
    previousScene=null;engine.configure(old.options);$('source-mode').value=old.options.sourceMode;$('test-port').value=old.options.testPort;$('listen-target').value=old.options.listenTarget;setListen(old.level);
    $('demo-status').textContent='Предыдущая сцена восстановлена. Звук остановлен.';refresh();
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
  $('audio-volume').value = String(DEFAULT_LISTEN_LEVEL*100);
  $('audio-volume').addEventListener('input',()=>{
    listenTouched=true;const level=Number($('audio-volume').value)/100;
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
  store.subscribe(()=>refresh());
  refresh();
  return engine;
}
