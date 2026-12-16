import { createInitialState, validateState, serializeState } from '../core/state/index.js';
const state = createInitialState();
const result = validateState(state);
const status = document.querySelector('#status');
status.dataset.valid = String(result.ok);
status.textContent = result.ok ? 'Модель состояния: проверка пройдена' : 'Ошибка модели состояния';
if (result.ok) {
  const counts = [
    ['Входные каналы', 'input'], ['Aux / USB', 'aux'], ['FX Returns', 'fxReturn'],
    ['Mix Bus', 'bus'], ['Matrix', 'matrix'], ['Main LR / C', 'main'],
  ].map(([label, type]) => [label, Object.values(state.console.channels).filter((c) => c.type === type).length]);
  counts.push(['DCA', Object.keys(state.console.dcaGroups).length],
    ['FX слоты', Object.keys(state.console.fx).length],
    ['Mute Groups', Object.keys(state.console.muteGroups).length],
    ['Посылы в Mix Bus', Object.keys(state.console.sends).length]);
  for (const [label, count] of counts) {
    const tile = document.createElement('div'), term = document.createElement('dt'), value = document.createElement('dd');
    term.textContent = label;
    value.textContent = String(count);
    tile.append(term, value);
    document.querySelector('#counts').append(tile);
  }
  const button = document.querySelector('#export');
  button.disabled = false;
  button.addEventListener('click', () => {
    const blob = new Blob([serializeState(state)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url; link.download = 'x32-development-state.json'; link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  });
}
