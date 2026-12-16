# X32 Training Simulator

Учебный симулятор цифрового микшера для браузера на JavaScript. Функциональные процедуры ориентированы на полноразмерную X32; визуальный интерфейс самостоятельный.

**Текущий этап: 02 — Command Engine.** Работают Console State, команды, переключение банков и контекстная привязка фейдеров, обе схемы Sends on Faders, журнал действий и импорт/экспорт снимка. Звук и полноценная панель микшера ещё не реализованы.

## Запуск в браузере

Приложение полностью клиентское: обычные HTML, CSS и JavaScript ES Modules. Нет Node.js на сервере, npm-зависимостей, Vite, сборки и backend API.

Рекомендуемая публикация — GitHub Pages: Settings → Pages → Deploy from a branch → main → /(root). После включения будет доступен адрес https://alexkselk.github.io/x32/. Никакой установки пользователем не требуется. До включения Pages этот адрес может быть недоступен.

Для локальной разработки можно обслуживать корень репозитория любым статическим HTTP-сервером. Например, если на компьютере уже есть Python:

```bash
python3 -m http.server 8000 --bind 127.0.0.1
```

Открыть http://127.0.0.1:8000/. Открытие index.html через file:// не поддерживается из-за политики загрузки ES-модулей.

## Проверка для разработчиков

Node.js (>=22) нужен исключительно для тестов; устанавливать npm-пакеты не требуется.

```bash
node --test
```

## API

```js
import { createConsoleStore } from './src/core/state/index.js';
import { getControlBinding } from './src/core/selectors/index.js';

const store = createConsoleStore();
store.dispatch({
  type: 'parameter.set', actor: 'user',
  targetId: 'in:01', parameterId: 'channel.faderDb', value: -10,
});
const binding = getControlBinding(store.getState(), 'left:01');
```

Модель неизменяема извне; UI отправляет команды и получает новую ревизию. Снимки JSON не являются нативными файлами X32.

## Документация

- [Техническое задание (16 глав)](docs/spec/)
- [Этап 00 — архитектура](docs/architecture/00-project-architecture.md)
- [Этап 01 — модель](docs/architecture/01-console-state.md)
- [Этап 02 — Command Engine и результаты тестирования](docs/architecture/02-command-engine.md)

Профиль x32-fullsize-development версии 1 — проектный, firmware не утверждена. Параметры, диапазоны и начальные значения не следует интерпретировать как заводские характеристики. Отключённые уровни представлены строкой "-inf".
