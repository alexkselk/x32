# X32 Training Simulator

Учебный симулятор цифрового микшера для браузера на JavaScript. Функциональные процедуры ориентированы на полноразмерную X32; визуальный интерфейс самостоятельный.

**Текущий этап: 07 — FX Rack.** Коммутация Input Signals, индивидуальных источников, Analog/Aux/P16/XLR и Card/AES50, 16 моно Mix Bus, stereo Main LR и реальное виртуальное прослушивание. Обработка HA/Trim, HPF, Gate, EQ и Compressor/Expander работает в реальном аудиотракте. Matrix и Main C реально маршрутизируются; FX1–4 поддерживают Hall Reverb и Stereo Delay с реальными возвратами. Insert, остальные FX, Solo/Monitor и DCA gain ещё не завершены.

## Запуск в браузере

Приложение полностью клиентское: обычные HTML, CSS и JavaScript ES Modules. Нет Node.js на сервере, npm-зависимостей, Vite, сборки и backend API.

Рекомендуемая публикация — GitHub Pages: Settings → Pages → Deploy from a branch → main → /(root). Опубликованная версия: https://alexkselk.github.io/x32/. Никакой установки пользователем не требуется.

Для локальной разработки можно обслуживать корень репозитория любым статическим HTTP-сервером. Например, если на компьютере уже есть Python:

```bash
python3 -m http.server 8000 --bind 127.0.0.1
```

Открыть http://127.0.0.1:8000/. Открытие index.html через file:// не поддерживается из-за политики загрузки ES-модулей.

## Быстрый запуск музыкального демо

Нажать **«Демо-группа»**: встроенный синтезированный инструментальный луп подаётся на Local 1–16 и запускается без изменения Console State, уровней прослушивания и выбранного выхода. Повторный запуск и Stop не сбрасывают микс. Внешняя звуковая карта не нужна.

На пустом микшере сначала нажать **«Стартовый микс»** (уровни, Pan, Mute и LR Assign CH1–16, Main LR master/Mute). Это отдельное действие, сохраняющее Routing, EQ, Gate, Compressor, FX, посылы, выбранный канал и банки. «Отменить микс» отменяет только настройки последней подготовки, которые по-прежнему совпадают с её значениями. Звук не запускается и не останавливается этими двумя кнопками. Поднимайте громкость прослушивания вручную, начиная с низкой. Monitor отделён от микса: 50% = 0 dB, 100% = +6 dB. Стереолимитер выхода браузера ограничивает sample peak на −1 dBFS без изменения Console State, его GR показывает индикатор LIMITER. Красные индикаторы каналов/Main по-прежнему означают перегрузку внутреннего сигнала.

Нажмите SELECT на нужном канале. Над фейдерами переключайте PREAMP / GATE / EQ / COMP. Активируйте соответствующий блок и настройте его. EQ использует 4 либо 6 полос; график соответствует вычисляемым коэффициентам. Gate/Comp показывают реальное уменьшение усиления. AudioWorklet требует HTTPS или localhost.

Пользовательские аудиофайлы и записи реальных инструментов пока не поддерживаются; демо синтетическое.

## Первый звук: синус или шум

1. Установить небольшую громкость на устройстве.
2. Нажать «Подготовить CH1 → Main (0 дБ)» — явно изменит CH1/Main fader, mute и Main Assign командами. Если использован импорт с неверным patch или активной группой Mute, устранить причину отдельно.
3. Выбрать тестовый порт Local 1 и Main LR, нажать «Запустить звук». Создаётся AudioContext, генерируется синус 1 кГц, peak 0.125 до обработки. Уровень прослушивания ограничен отдельно от модели.
4. Изменять фейдер CH1, Main LR, Mute или Main Assign; реальные измерения Peak/RMS появляются после заполнения окна.
5. Нажать «Стоп» для отключения. При скрытии вкладки звук останавливается; автоматического возобновления нет.

Кнопка «Проверить звук и маршрутизацию без воспроизведения» запускает 80 проверок реального PCM посредством OfflineAudioContext в браузере (44.1/48 кГц). Она доступна при остановленном аудиодвижке. Эта проверка не заменяет тест на оригинальном оборудовании.

## Mix Bus и Matrix

В демо выберите вход через SELECT, откройте SENDS, поднимите посыл в Bus 1, включите правый банк Bus 1–8 и поднимите мастер Bus 1. В «Слушать» выберите Bus 1 — сигнал слышен без виртуального XLR patch. Выберите Bus 1 через SELECT и SENDS, поднимите Matrix 1 send, переключите правый банк Matrix / Main C, поднимите Matrix 1 master, выберите Matrix 1 в «Слушать». Для Main C используйте вкладку MAIN исходного канала, Mono Assign/Level и отдельный мастер Main C. SUB включает unity post-fader назначение. SOF управляет теми же посылами вертикальными фейдерами. При SELECT Matrix вкладка FEEDS показывает только входящие посылы Bus/Main → Matrix. Matrix не отправляет сигнал в Mix Bus, Main или другую Matrix; её выход назначается через Routing.

## FX Rack

1. Если микшер пуст, нажмите «Стартовый микс». Запустите «Демо-группа», выберите SELECT CH 2 (Snare) и вкладку FX RACK.
2. Выберите FX 1, Hall Reverb (или Stereo Delay), Input L/R Bus 13 (по умолчанию).
3. Нажмите «Подготовить посыл SELECT → FX»: настраивается post-fader посыл −10 dB, Bus master 0 dB, возвраты −8 dB, Pan L/R и Main LR Assign. Банк Aux / USB / FX открывается автоматически.
4. Регулируйте реальные FX 1 L / R фейдеры, MUTE и параметры эффекта. IN/WET метры — реальный сигнал до/после эффекта. Сухой источник остаётся в Main LR.
5. Для ручной настройки: SENDS → Mix Bus → Bus master → назначить входы слота → FX Return L/R. В новой сцене возвраты назначены в Main LR и панорамированы L/R; поднимите их фейдеры. Для старой сцены проверьте RET L/R → LR ON в FX Rack или LR-кнопки на полосах. Off даёт тишину на wet-выходе; петли обратной связи между шинами и FX запрещены.

FX5–8 (Insert) и другие модели FX пока недоступны. Алгоритмы учебные, а не измеренная копия аппаратного DSP.

## Эксперимент с маршрутизацией

Выберите Routing I/O → Inputs → 01 → AES50-A 17, нажмите «Предпросмотр», затем «Подтвердить». CH1–8 получают AES50-A 17–24. Выберите тестовый порт AES50-A 17, чтобы услышать его на CH1, либо Local 1 для проверки отключённого пути.

Для посыла в Bus 1 установите Send Level 0 dB, Pre-Fader, выключите Send Mute. Поднимите Bus 1 до 0 dB через SELECT и общий контроллер. Прослушивайте XLR 1 (в исходной конфигурации Out 1 → XLR 1). Смена tap Post-Fader связывает этот посыл с фейдером CH1. Смена Analog Out или XLR не меняет внутренний микс.

## Проверка для разработчиков

Node.js (>=22) нужен исключительно для тестов; устанавливать npm-пакеты не требуется.

```bash
node --test
```

## API

```js
import { createConsoleStore } from './src/core/state/index.js';
import { createRoutingAudioEngine } from './src/audio/index.js';

const store = createConsoleStore();
const audio = createRoutingAudioEngine({store});

// Вызывается обработчиком явного пользовательского действия:
// await audio.start();
// audio.readTelemetry();
// await audio.stop();
```

Console State неизменяем извне, audio подписан на команды и не меняет параметры. Снимки JSON не являются нативными файлами X32; AudioContext, аудиобуферы и прослушивание не входят в снимок.

## Документация

- [Техническое задание (16 глав)](docs/spec/)
- [Этап 00 — архитектура](docs/architecture/00-project-architecture.md)
- [Этап 01 — модель](docs/architecture/01-console-state.md)
- [Этап 02 — Command Engine](docs/architecture/02-command-engine.md)
- [Этап 03 — Audio Engine и результаты тестирования](docs/architecture/03-audio-engine.md)
- [Этап 04 — Routing Engine](docs/architecture/04-routing-engine.md)
- [Этап 04a — Virtual Soundcheck](docs/architecture/04a-virtual-soundcheck.md)
- [Этап 04b — Mixer Surface](docs/architecture/04b-fader-surface.md)
- [Этап 05 — Channel Processing](docs/architecture/05-channel-processing.md)
- [Этап 06 — Mix Bus / Matrix](docs/architecture/06-mix-bus-matrix.md)
- [Этап 07 — FX Rack](docs/architecture/07-fx-rack.md)
- [07.4 — выход Monitor](docs/architecture/07a-monitor-output.md)
- [07.5 — HOME / CONFIG, Bus Send Configuration](docs/architecture/07b-home-bus-config.md)
- [07.6 — Stereo Link и FX L/R Link](docs/architecture/07c-stereo-link.md)
- [07.8 — FX Output, интерактивный EQ, RTA и план виртуального AES50](docs/architecture/07d-fx-return-eq-rta.md)
- [07.9 — графики Gate и Dynamics](docs/architecture/07e-dynamics-graphs.md)
- [08.0 — локальный джазовый мультитрек](docs/architecture/08-local-jazz-multitrack.md)
- [08.3 — мониторное прослушивание SOLO (AFL)](docs/architecture/08a-monitor-solo.md)

Профиль x32-fullsize-development версии 1 — проектный, firmware не утверждена. Схема проекта v6 поддерживает импорт v1–v5. Аудиограф не воспроизводит полную X32. Параметры, диапазоны и начальные значения не следует интерпретировать как заводские характеристики. Отключённые уровни представлены строкой "-inf".
