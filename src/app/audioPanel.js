import { createAudioEngine, isAudioSupported, runOfflineChecks, TAP_IDS, DEFAULT_LISTEN_LEVEL } from '../audio/index.js';

const meterKeys = ['input','channel','main','output'];
const statusNames = { idle:'Не запущен', starting:'Запуск…', running:'Аудиограф запущен',
  suspended:'Приостановлен', stopped:'Остановлен', fault:'Ошибка аудио' };
const formatDb = value => value === -Infinity ? '−∞' : value.toFixed(1);

export function mountAudioPanel(store) {
  const $ = id => document.getElementById(id);
  const engine = createAudioEngine({store});
  let frame = null, lastRead = 0, offlineBusy = false;
  const refresh = () => {
    const telemetry = engine.readTelemetry();
    $('audio-state').textContent = statusNames[telemetry.status] ?? telemetry.status;
    $('audio-state').dataset.error = String(telemetry.status === 'fault');
    $('audio-start').disabled = offlineBusy || !isAudioSupported() || ['running','starting'].includes(telemetry.status);
    $('audio-offline-test').disabled = offlineBusy || ['starting','running','suspended'].includes(telemetry.status);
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
    const source = store.getState().console.routing.inputSources['in:01'];
    const patchWarning = source.sourceId !== 'port:local-in:01' || source.component !== 'mono'
      ? ' · Local 1 не подключён к CH1; тестовый вход заглушён.' : '';
    $('audio-telemetry').textContent = telemetry.error
      ? telemetry.error
      : telemetry.valid
        ? `${telemetry.sampleRate} Гц · применённая ревизия ${telemetry.appliedRevision} (только тестовый тракт)${patchWarning}`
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
    const level=Number($('audio-volume').value)/100;
    if (engine.setListeningLevel(level)) $('audio-volume-value').textContent = `${Math.round(level*100)}%`;
    refresh();
  });
  $('audio-offline-test').addEventListener('click',async()=>{
    if(offlineBusy || ['starting','running','suspended'].includes(engine.getStatus().status))return;
    offlineBusy=true;refresh();
    $('audio-offline-result').textContent='Рендеринг тестовых сигналов без физического вывода…';
    $('audio-offline-details').replaceChildren();
    try {
      const report=await runOfflineChecks();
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
