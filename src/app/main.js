import { mountChannelPanel } from './channelPanel.js';
import { createConsoleStore, serializeState } from '../core/state/index.js';
import { CHANNELS, BANKS, pad } from '../core/registry/entities.js';
import { deriveSofMode, getControlBinding } from '../core/selectors/index.js';
import { MAX_SNAPSHOT_CHARS } from '../core/commands/index.js';
import { mountRoutingPanel } from './routingPanel.js';
import { createSoloMonitor } from './soloMonitor.js';
import { mountFaderSurface } from './faderSurface.js';
import { mountAudioPanel } from './audioPanel.js';

const store = createConsoleStore();
const $ = (id) => document.getElementById(id);
const bankNames = {
  'inputs-1-16': 'CH 1–16', 'inputs-17-32': 'CH 17–32', 'aux-usb-fx': 'Aux / USB / FX',
  'bus-masters': 'Bus Masters', dca: 'DCA', 'buses-1-8': 'Bus 1–8',
  'buses-9-16': 'Bus 9–16', 'matrix-main-c': 'Matrix / Main C',
};
const controlLabels = [
  ['selected:level','SELECT · Level'], ['selected:mute','SELECT · Mute'],
  ['selected:main-assign','SELECT · Main Assign'],
  ['selected:trim','SELECT · Trim'], ['selected:ha-gain','SELECT · HA Gain'], ['main','Main LR'],
  ...Array.from({length:16},(_,i)=>[`left:${pad(i+1)}`,`Left ${i+1}`]),
  ...Array.from({length:8},(_,i)=>[`right:${pad(i+1)}`,`Right ${i+1}`]),
];
const options = (select, items) => {
  for (const [value, label] of items) {
    const option = document.createElement('option');
    option.value = value; option.textContent = label;
    select.append(option);
  }
};
options($('channel'), CHANNELS.map(c=>[c.id,c.label]));
options($('control'), controlLabels);
let activeBinding = null;
const status = (message, error = false) => {
  $('status').textContent = message;
  $('status').dataset.error = String(error);
};
const dispatch = (type, fields) => store.dispatch({type,actor:'user',...fields});
const bankButtons = {left:[],right:[]};
for(const side of ['left','right']){
  for(const layer of BANKS[side]){
    const button=document.createElement('button');
    button.type='button';button.className='surface-bank-button';
    button.textContent=bankNames[layer];button.dataset.layer=layer;
    button.setAttribute('aria-pressed','false');
    button.addEventListener('click',()=>dispatch('bank.select',{side,layer}));
    bankButtons[side].push({layer,button});$(side+'-bank').append(button);
  }
}
function renderBinding(state) {
  activeBinding = getControlBinding(state, $('control').value);
  $('apply').disabled = !activeBinding;
  $('value').disabled = !activeBinding;
  if (!activeBinding) {
    $('binding').textContent = 'Контроллер недоступен в текущем контексте.';
    $('value').value = '';
    return;
  }
  $('value').value = String(activeBinding.value);
  const p = activeBinding.definition;
  const domain = p.valueType === 'boolean' ? 'true / false'
    : p.valueType === 'enum' ? p.values.join(' / ')
    : `${p.range[0]}…${p.range[1]}${p.allowsNegativeInfinity ? ' или -inf' : ''}${p.unit ? ' '+p.unit : ''}`;
  $('binding').textContent = `${activeBinding.targetId} · ${activeBinding.parameterId} | ${domain} | rev ${activeBinding.revision}`;
}

function render(state,event) {
  $('revision').textContent=String(state.revision);
  $('channel-count').textContent=String(Object.keys(state.console.channels).length);
  $('send-count').textContent=String(Object.keys(state.console.sends).length);
  $('dca-count').textContent=String(Object.keys(state.console.dcaGroups).length);
  $('fx-count').textContent=String(Object.keys(state.console.fx).length);
  $('channel').value=state.session.selectedChannelId;
  for(const side of ['left','right'])for(const {layer,button} of bankButtons[side])
    button.setAttribute('aria-pressed',String(state.session.banks[side]===layer));
  $('sof').setAttribute('aria-pressed',String(state.session.sof.active));
  const mode=deriveSofMode(state);
  $('sof').disabled=!mode && !state.session.sof.active;
  $('sof-mode').textContent=state.session.sof.active
    ? ({'inputs-to-bus':'SOF: входы → выбранная шина','source-to-buses':'SOF: выбранный источник → шины','source-to-matrices':'SOF: выбранная шина → Matrix','buses-to-matrix':'SOF: Mix Bus → выбранная Matrix'}[mode]??'SOF')
    : state.console.channels[state.session.selectedChannelId].type==='matrix'
      ? 'Matrix принимает сигнал от Mix Bus и Main. Обратных посылов нет. Для SOF выберите левый банк Bus Masters.'
      : 'SOF выключен. Выберите совместимые SELECT и банк: вход → Bus или Bus/Main → Matrix.';
  renderBinding(state);
  $('events').replaceChildren();
  for(const entry of store.getEvents().slice(-8).reverse()){
    const row=document.createElement('tr');
    for(const text of [entry.eventId,entry.command.type ?? '—',entry.status+(entry.errorCode?' / '+entry.errorCode:''),String(entry.revision)]){
      const cell=document.createElement('td');cell.textContent=text;row.append(cell);
    }
    $('events').append(row);
  }
  if(event) status(`${event.command.type ?? 'Команда'}: ${event.status}${event.errorCode?' — '+event.errorCode:''}`,event.status==='rejected');
}
$('channel').addEventListener('change',()=>dispatch('channel.select',{targetId:$('channel').value}));
$('sof').addEventListener('click',()=>dispatch('sof.set',{active:!store.getState().session.sof.active}));
$('control').addEventListener('change',()=>{
  const state=store.getState();renderBinding(state);
});
$('command-form').addEventListener('submit',event=>{
  event.preventDefault();
  const b=activeBinding;
  if(!b)return;
  const raw=$('value').value.trim(), type=b.definition.valueType;
  let value=raw;
  if(type==='boolean') {
    if(!['true','false'].includes(raw)){status('Допустимые значения: true или false',true);return;}
    value=raw==='true';
  } else if(type==='number' && raw!=='-inf') {
    if(raw===''||!Number.isFinite(Number(raw))){status('Введите число или -inf для уровня',true);return;}
    value=Number(raw);
  }
  dispatch('control.set',{controlId:b.controlId,targetId:b.targetId,parameterId:b.parameterId,value,expectedRevision:b.revision});
});
$('export').addEventListener('click',()=>{
  const blob=new Blob([serializeState(store.getState())],{type:'application/json'});
  const url=URL.createObjectURL(blob),link=document.createElement('a');
  link.href=url;link.download='x32-development-state.json';link.click();
  setTimeout(()=>URL.revokeObjectURL(url),1000);
});
$('import').addEventListener('change',async()=>{
  const input=$('import'),file=input.files?.[0],expectedRevision=store.getState().revision;
  input.value='';
  if(!file)return;
  if(file.size>MAX_SNAPSHOT_CHARS){status('Файл слишком большой',true);return;}
  try { const json=await file.text();dispatch('project.restore',{json,expectedRevision}); }
  catch { status('Не удалось прочитать файл',true); }
});
const soloMonitor=createSoloMonitor(store);
const surface=mountFaderSurface(store,soloMonitor);
store.subscribe(render);
render(store.getState());
status('Модель и Command Engine готовы.');
const processing=mountChannelPanel(store);
mountAudioPanel(store,surface,processing,{soloMonitor});
mountRoutingPanel(store);
