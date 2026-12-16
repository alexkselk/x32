# Этап 03. Audio Engine — первый тестовый тракт

Статус: реализован браузерный Web Audio graph первой вертикали, runtime lifecycle, применяемые параметры и телеметрия. Не полная эмуляция X32. Основание: GEN-005 и TECH-004 главы 01, главы 05/08, QA-001–009, FIX-02 и допуски главы 16, архитектура этапа 00/02.

## 1. Объём

Только один синтетический источник Local 1 (FIX-02), один логический Input CH1 и Main LR как моно диагностический тракт с браузерным upmix на физический стереовыход. Не реализованы general routing, полный Main L/R pan law, 32 канала аудио, Matrix/Mix Bus/FX/SOF audio, DCA gain, HA/Trim, EQ/dynamics, insert, мониторинг. Сохраняются модель и регистр параметров предыдущих этапов, но их наличие не означает исполнение DSP.

```mermaid
flowchart TD
 S[Oscillator sine 1000 Hz] --> I[Source amplitude 0.125]
 I --> R[Local 1 source gate]
 R --> T1[CH1 pre-fader Analyser]
 T1 --> F[CH1 GainNode fader]
 F --> M[CH1 effective mute gate]
 M --> T2[CH1 post-fader Analyser]
 T2 --> A[Main Assign gate]
 A --> MF[Main LR GainNode fader]
 MF --> MM[Main effective mute gate]
 MM --> T3[Main post-fader Analyser]
 T3 --> V[Independent listen GainNode]
 V --> L[Sample ceiling WaveShaper]
 L --> T4[Browser output Analyser]
 T4 --> D[AudioContext destination]
```

Именованные точки: lab:in:01:pre-fader, lab:in:01:post-fader, lab:main:LR:post-fader, lab:browser-output. Это идентификаторы первого тестового графа, не разрешение конфликтов всех TAP из 04/08. При неверном sourceId/component у CH1 source gate закрывается; отсутствующий сигнал не подменяется показаниями другого канала. Выход браузера не равен физическому XLR patch.

## 2. Применение параметров

compileTestPath(state) читает:
- routing.inputSources['in:01'] — разрешение сигнала только для port:local-in:01 (mono);
- in:01 channel.faderDb, channel.muted, channel.mainAssign;
- main:LR channel.faderDb, channel.muted;
- project effective mute reasons (локальный, Mute Group, DCA mute, согласно этапу 02, без заявлений о точных hardware taps).

Gain = 10^(dB/20), "-inf" → 0. Нет искусственной суммирующей DCA-шины. DCA level и прочие параметры не влияют на тестовый граф. Источник фиксирован по амплитуде и частоте, поэтому никакой микрофон, пользовательский файл и внешнее оборудование не требуются. Полноценные генераторы и источники добавляются позднее.

Работает один command store. createAudioEngine({store}) не создаёт AudioContext и не изменяет состояние. После явного start() подписчик переводит принятые команды в AudioParam; неизменившиеся параметры, no-op/rejected commands и bank navigation не переподключают граф. Переход параметра: 15 ms linear ramp (предложенная модель), cancelAndHoldAtTime или fallback cancelScheduledValues/setValueAtTime.

## 3. Жизненный цикл и ограничение прослушивания

idle → starting → running / suspended → stopped / fault. Context создаётся и resume() вызывается в рамках прямого пользовательского клика. Старт не поднимает фейдеры автоматически. Отдельная видимая команда интерфейса «Подготовить CH1 → Main (0 дБ)» отправляет пять обычных parameter.set для fader, mute и Main Assign; её действие намеренное, это не полный Recall и не изменение исходного patch или состава групп. Повторный start во время ожидания использует то же обещание; generation token предотвращает воскресший звук после stop и гонку между экземплярами context.

stop немедленно отсоединяет узлы и останавливает oscillator, затем закрывает context. При ошибке графа применяется fail-closed, Console State остаётся принят (ошибку DSP нельзя скрывать rollback более новой команды). dispose отписывается от store. При скрытии вкладки или pagehide UI останавливает прослушивание, не возобновляет автоматически.

Runtime listeningLevel 0…1, начальное 0.2. Физический listen gain <=0.05, дополнительная симметричная WaveShaper sample ceiling ±0.1. Синтетический peak 0.125, два fader с максимумом +10 dB: при уровне прослушивания 100% ожидаемый peak не выше 0.0625 на этой линейной вертикали. Уровень по умолчанию намеренно тихий; ползунок не меняет внутренний Main fader. Внутренние измерения/clip берутся до защитной границы. WaveShaper не является смоделированным фирменным Limiter, не гарантирует акустический SPL (аналоговое усиление на устройстве неизвестно).

## 4. Телеметрия

4 AnalyserNode читают реальные time-domain Float32Array длиной 2048. peak=max(abs(x)), rms=sqrt(mean(x²)), dBFS=20log10(amplitude); при цифровой тишине -Infinity — корректное runtime значение. NaN, пустые/невалидные PCM, отключённый или suspended context не выдаются за тишину. CLIP при sample peak >=1 (не true-peak). UI читает ближайшее окно не чаще ~12.5 Гц, не симулирует движущиеся метры по значениям параметров.

scheduledRevision — ревизия, по которой аудиопараметры запланированы. appliedRevision подтверждается только после заполнения нового окна (сглаживание + 2048 отсчётов + запас 256 отсчётов) и получения валидных PCM от всех четырёх taps. Это подтверждение области test-path, а не аппаратно измеренная latency и не утверждение, что вся модель консоли исполняется. В ожидании readTelemetry возвращает valid:false, taps:null, reason. Изменения с тем же аудиопланом могут подтверждать новую ревизию после сохранения валидности окна без новой перестройки. После явного resume нужно свежее окно.

## 5. Модули и API

| Файл | Назначение |
|---|---|
| src/audio/dsp/levels.js | Чистые расчёты gain, peak, RMS, dBFS |
| src/audio/engine/testPath.js | Компилятор первой вертикали из Console State |
| src/audio/engine/testGraph.js | Web Audio nodes, taps, ramp, cleanup |
| src/audio/engine/audioEngine.js | Lifecycle, state subscriptions, revisions, телеметрия |
| src/audio/engine/offlineCheck.js | Проверка браузерного OfflineAudioContext |
| src/audio/index.js | Публичный API |
| src/app/audioPanel.js | Управление и измерения в статическом UI |
| tests/unit/audio.test.js | 20 unit/contract tests AE-001–020 |

```js
import { createConsoleStore } from './src/core/state/index.js';
import { createAudioEngine } from './src/audio/index.js';
const store = createConsoleStore();
const audio = createAudioEngine({ store });
// Из пользовательского click:
// await audio.start();
// const meters = audio.readTelemetry();
// await audio.stop();
```

createContext инъектируется для unit-тестов, не является дополнительной зависимостью. Node.js только для node:test, клиентская страница без npm-пакетов, сборки и backend. GitHub Pages main/(root) — отдельная настройка публикации; .nojekyll и относительные пути сохранены.

## 6. Проверки

Локальный прогон 17.12.2026, Node.js 24.24.0:

| Набор | Объём | Результат |
|---|---|---|
| ST-001–016 | Модель состояния | 16/16 Pass |
| CE-001–019 | Команды, банки, SOF, revision и snapshot | 19/19 Pass |
| APP-001 | DOM stub: команды, подготовка CH1, отсутствие ложных измерений | 1/1 Pass |
| AE-001–004 | Gain, аналитический синус, PCM math, mute/patch | 4/4 Pass |
| AE-005–006 | Граф, Analyser buffers, ceiling, cleanup (AudioContext stub) | 2/2 Pass |
| AE-007–011 | Явный запуск/stop, revision, smoothing, navigation, controls и restore (stub) | 5/5 Pass |
| AE-012–017 | Ошибки, гонки, suspend/resume, invalid PCM, dispose (stub) | 6/6 Pass |
| AE-018–020 | Нет ложной offline-приёмки, fail-closed и повторный start | 3/3 Pass |

Всего 56/56. Проверены HTTP раздача subpath и синтаксис всех JS. Аналитическая математика и управление узлами проверены, но AudioContext stub не воспроизводит DSP. В текущей среде бинарник Chromium отсутствует, поэтому реальный browser playback и OfflineAudioContext пока **Not Run**. На устройстве пользователя кнопка «Проверить DSP без звука» выполняет 20 реальных PCM-проверок (10 сценариев на каждой частоте 44.1/48 кГц, stereo buffer): unity, -6 dB (CH1 и Main), несколько mute/assign/patch состояний, предельное усиление, нулевой listen. Проверяются RMS с допуском ±0.1 dB, тишина <=1e-5 peak, потолок выхода. Offline-тест не подключается к физическому устройству, доступен только при остановленном real-time engine.

Измерения внутреннего тракта и точное аппаратное соответствие оригинальной X32 не заявляются; IT-001–024 целиком ещё не пройдены. Профиль разработки, защитный уровень, smoothing и lab tap IDs — проектные решения. Browser CI и аппаратные проверки впереди.

## 7. Следующий этап

Routing Engine: разделение логических каналов и виртуальных портов с исполняемыми маршрутизаторами, preview/commit, расширение графа на несколько входов, sends и выходные назначения, защита от циклов; уточнение AUD-001–005. Вместо временного test path — компилятор именованных signal taps и проверка фактических PCM маршрутов.
