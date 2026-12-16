import { createConsoleStore, serializeState } from '../core/state/index.js';
import { CHANNELS, BANKS, pad } from '../core/registry/entities.js';
import { deriveSofMode, getBankBindings, getControlBinding } from '../core/selectors/index.js';
import { MAX_SNAPSHOT_CHARS } from '../core/commands/index.js';
import { mountRoutingPanel } from './routingPanel.js';
import { mountAudioPanel } from './audioPanel.js';

const store = createConsoleStore();
const $ = (id) => document.getElementById(id);
const bankNames = {
  'inputs-1-16': 'CH 1–16', 'inputs-17-32': 'CH 17–32', 'aux-usb-fx': 'Aux / USB / FX',
  'bus-masters': 'Bus masters', dca: 'DCA', 'buses-1-8': 'Bus 1–8',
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
options($('left-bank'), BANKS.left.map(id=>[id,bankNames[id]]));
options($('right-bank'), BANKS.right.map(id=>[id,bankNames[id]]));
options($('control'), controlLabels);
let activeBinding = null;
const status = (message, error = false) => {
  $('status').textContent = message;
  $('status').dataset.error = String(error);
};
const dispatch = (type, fields) => store.dispatch({type,actor:'user',...fields});
const showValue = (x) => x === '-inf' ? '−∞' : String(x);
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

function renderStrips(state, side) {
  const box = $(side+'-strips');
  box.replaceChildren();
  getBankBindings(state,side).forEach((binding,i)=>{
    const controlId = `${side}:${pad(i+1)}`;
    const button=document.createElement('button');
    button.type='button';button.className='strip';button.disabled=!binding;
    button.setAttribute('aria-pressed',String($('control').value===controlId));
    button.textContent=binding ? binding.targetId.replace('send:','→ ') : '—';
    button.title=binding ? `${binding.targetId} · ${binding.parameterId}` : 'Пустая полоса';
    const value=document.createElement('span');value.textContent=binding ? showValue(binding.value) : '—';
    button.append(value);
    button.addEventListener('click',()=>{
      $('control').value=controlId;
      renderBinding(store.getState());renderStrips(store.getState(),'left');renderStrips(store.getState(),'right');
      $('value').focus();
    });
    box.append(button);
  });
}
function render(state,event) {
  $('revision').textContent=String(state.revision);
  $('channel-count').textContent=String(Object.keys(state.console.channels).length);
  $('send-count').textContent=String(Object.keys(state.console.sends).length);
  $('dca-count').textContent=String(Object.keys(state.console.dcaGroups).length);
  $('fx-count').textContent=String(Object.keys(state.console.fx).length);
  $('channel').value=state.session.selectedChannelId;
  $('left-bank').value=state.session.banks.left;
  $('right-bank').value=state.session.banks.right;
  $('sof').checked=state.session.sof.active;
  const mode=deriveSofMode(state);
  $('sof').disabled=!mode && !state.session.sof.active;
  $('sof-mode').textContent=state.session.sof.active
    ? (mode==='inputs-to-bus' ? 'SOF: входы → выбранная шина' : 'SOF: выбранный источник → шины')
    : 'SOF выключен. Для включения выберите вход с правым банком Bus или Bus с левым банком входов.';
  renderBinding(state);renderStrips(state,'left');renderStrips(state,'right');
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
$('left-bank').addEventListener('change',()=>dispatch('bank.select',{side:'left',layer:$('left-bank').value}));
$('right-bank').addEventListener('change',()=>dispatch('bank.select',{side:'right',layer:$('right-bank').value}));
$('sof').addEventListener('change',()=>dispatch('sof.set',{active:$('sof').checked}));
$('control').addEventListener('change',()=>{
  const state=store.getState();renderBinding(state);renderStrips(state,'left');renderStrips(state,'right');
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
store.subscribe(render);
render(store.getState());
status('Модель и Command Engine готовы.');
mountAudioPanel(store);
mountRoutingPanel(store);
