# Этап 00. Архитектура X32 Training Simulator

Статус: исходное архитектурное решение v0.1. **Обновление этапа 02:** технологический выбор уточнён в [02-command-engine.md](02-command-engine.md): браузерные ES-модули напрямую из репозитория, без Vite, сборки и серверного Node.js. Node.js применяется только для автоматизированных тестов. Раздел 2 и указания Vite/lockfile в исходном плане исторические. Остальные архитектурные границы сохраняются.
Основание: docs/spec/01-general.md, 02-console-structure.md, 16-integration-tests.md (включая AUD-001–017); остальные главы остаются нормативным входом для реализации соответствующих подсистем.

## 1. План реализации

| Этап | Результат | Зависимости |
|---|---|---|
| 00 | Архитектура и контракты | ТЗ |
| 01 | Каркас проекта, Console State, registry и профиль | 00 |
| 02 | Command Engine, selectors, журнал, persistence | 01 |
| 03 | Audio Engine, синтетические источники, измерения | 02 |
| 04 | Routing Engine | 03 |
| 05 | DSP: preamp, gate, dynamics, EQ, delay | 04 |
| 06 | Mix Engine: Bus, Main, Matrix, DCA, SOF | 04–05 |
| 07 | Hardware Surface | 02, 06 |
| 08 | Screen UI | 07 |
| 09 | FX Engine | 03–08 |
| 10 | Monitoring, Solo, Talkback, Oscillator | 06–08 |
| 11 | Console Management: Scenes, Libraries, Setup, Assign, Mute Groups | 02, 06–10 |
| 12 | Virtual Devices: AES50, USB, MIDI, DAW | 04, 11 |
| 13 | Training Engine | 02–12 |
| 14 | Integration & Release | 01–13 |

Порядок обозначает основные поставки, а не запрет ранних тестов и интерфейсных прототипов. На каждом этапе: требования → реализация → тесты → отчёт → отдельный коммит. Не заявлять Pass без запуска. Функции вне реализованного объёма явно недоступны. MVP и границы релиза уточняются отдельно.

## 2. Технологии (проектный выбор)

- JavaScript ES modules, HTML, CSS, JSDoc для контрактов; без обязательного UI-фреймворка.
- Vite для dev server и production build; приложение не зависит от серверного API для штатного виртуального режима.
- Web Audio API; стандартные AudioNodes где достаточны, AudioWorklet для собственных realtime DSP; OfflineAudioContext и чистые математические функции для тестов.
- Vitest для unit, Playwright для browser E2E, GitHub Actions для CI. Версии и lockfile фиксируются на этапе 01.
- IndexedDB для локальных проектов/аудио, экспорт и импорт версионированного JSON; крупные аудиофайлы хранятся отдельно, по стабильным ссылкам/manifest.
- Desktop-first; поддержку конкретных браузеров и устройств определяют тесты, не выбор стека. Запуск аудио только после явного действия пользователя.

## 3. Целевая структура репозитория

```text
docs/
  spec/                     # 16 глав ТЗ
  architecture/             # контракты, ADR, профиль и аудит
src/
  app/                      # composition root, lifecycle
  core/
    state/                  # начальное состояние, store, schema
    registry/               # параметры, каналы, capabilities, профили
    commands/               # команды, handlers, validation
    selectors/              # производные значения, bindings
  audio/
    engine/                 # AudioContext, graph lifecycle
    routing/                # patch, graph compiler
    dsp/                    # математические модели
    worklets/               # realtime processors
    mix/                    # sends, buses, DCA, matrix
    fx/
    monitoring/
    telemetry/
  ui/
    surface/
    screen/
    controls/
    styles/
  management/               # scene, library, setup, assign, recall
  devices/                  # virtual AES50, USB, MIDI, DAW
  persistence/              # migration, IndexedDB, import/export
  training/                 # scenario, objectives, grading, replay
tests/
  unit/
  dsp/
  integration/
  e2e/
  training/
  fixtures/
  hardware/
  reports/
public/                     # статические ресурсы
index.html
package.json
```

Это целевая структура, не список существующих файлов. Не создавать пустые заглушки всех будущих модулей ради видимости готовности.

## 4. Потоки данных и границы

```mermaid
flowchart TD
 H[Hardware Surface] --> C[Command Engine]
 U[Screen UI] --> C
 D[Device adapters] --> C
 T[Training actions] --> C
 C --> V[Validate / reduce]
 V --> S[Console State / revision]
 S --> B[Selectors and bindings]
 B --> H
 B --> U
 S --> A[Audio Engine]
 A --> M[Telemetry / applied revision]
 M --> H
 M --> U
 M --> T
 C --> E[Command events]
 E --> T
 S --> P[Persistence]
 P --> C
```

ARCH-001. Только Command Engine изменяет каноническое состояние после инициализации; UI, audio и training не мутируют его напрямую.
ARCH-002. Store и reducers не зависят от DOM, AudioContext, IndexedDB, таймеров или сетевых адаптеров. App связывает модули. Audio, UI, training и persistence зависят от публичных контрактов core, не наоборот.
ARCH-003. Два интерфейса одного параметра используют один parameterId и targetId. Binding вычисляется из текущего режима, выбранного канала, профиля и контекста.
ARCH-004. DSP читает аудиорелевантный срез состояния и изменения; телеметрия не переписывает настройки. Навигация не перестраивает граф, кроме явно определённых follow-эффектов.
ARCH-005. Training читает события и измерения; сценарные изменения выполняет командами с actor=training. Отключение training не меняет штатную логику.
ARCH-006. Адаптеры внешних устройств используют команды и отдельные аудиовходы/выходы, не имеют скрытого пути изменения параметров.

## 5. Модель состояния

Логически разделить:
- console: channels, headAmps, ports, routing, sends, buses, matrix, links, dcaGroups, muteGroups, fx, monitoring, solo, talkback, oscillator, setup, assign;
- session: selectedChannelId, banks, sof, screen, encoderLayer, overlay, pendingSelections, modal, focus; единый store, но отдельная область сохранения;
- management: shows/scenes/snippets/cues/libraries, ссылки на снимки и настройки recall;
- runtime (вне сериализуемого store): AudioNodes, worklet ports, filter histories, envelopes, meters, audio buffers, applied revision, device handles;
- training: независимое состояние упражнения, ссылки на исходный снимок, журнал и результаты.

Snapshot проекта содержит schemaVersion, profileId, profileVersion, console, management, manifest ресурсов и опциональный session. Scene snapshot — отдельная маска параметров, не полный проект. Runtime не сериализуется. -Infinity кодируется явно ("-inf" в допустимых полях), NaN/Infinity и неизвестные значения не подменяются нулём. Импорт сначала валидируется и мигрируется, затем применяется одной командой. Неизвестный профиль/версия — явная ошибка, исходный проект сохраняется.

Идентичность: in:01…32, aux:01…08, fxret:01:L…04:R, bus:01…16, matrix:01…06, main:LR, main:C, dca:01…08, fx:01…08, port:local-in:01…32. Main LR — одна логическая стереошина, L/R — сигнальные компоненты. DCA не является аудиоканалом. Это предлагаемые канонические ID, не маркировка X32.

## 6. Реестр параметров

Каждое определение содержит parameterId, targetTypes, valueType, unit, range/enum, step, default, scale, availability, persistenceScope, provenance, requirementKeys, verificationStatus. Неизвестные границы/default обозначаются unknown, не придумываются как заводские. Для рабочего учебного профиля допустима отдельно маркированная project approximation. Неизвестное критичное поведение блокирует соответствующий тест точности.

Раздельные таблицы: device/profile capabilities; parameter definitions; signal tap IDs и влияние обработки; context bindings; recall/safe matrix; требования и тесты. Не дублировать изменяемые значения в registry. В частности HA gain и phantom принадлежат физическому порту, trim — каналу; solo activeChannelIds — единственный источник solo; useMasterFader — единственная настройка переназначения master.

## 7. Командный контракт

```js
// Предлагаемый интерфейс, не готовая реализация.
dispatch({
  type: 'parameter.set',
  actor: 'user',
  targetId: 'in:01',
  parameterId: 'channel.faderDb',
  value: -10
});
// -> { ok, revision, eventId, error? }
```

Внутренние команды: parameter.set, channel.select, bank.select, sof.set, routing.preview, routing.commit, scene.recall, project.restore и специализированные операции. Публичный dispatch синхронно валидирует и атомарно изменяет store; эффекты аудио/хранилища асинхронны. Rejected: никаких частичных изменений, код ошибки и событие. No-op: фиксируется как действие без новой ревизии. Каждое изменение увеличивает монотонную revision. Pending preview принадлежит контексту и исходной ревизии; устаревший commit не применяется молча. Составные recall/link/patch операции атомарны на уровне модели. При ошибке применения DSP показывается fault и несовпадение ревизий, прослушивание безопасно прекращается; не утверждать успешную аудиоприёмку до подтверждения. Не делать скрытый rollback с потерей более новых команд.

Событие: eventId, actor, command, status, previousRevision, revision, changedPaths, errorCode, timestamp. Replay использует исходные события/seed и отдельный actor; журнал не заменяет state. Не включать пользовательские PCM или секреты в журнал.

## 8. Audio Engine

Audio graph компилируется из логических каналов, маршрутов, capabilities и именованных taps. Различать топологические изменения (перекоммутация) и изменение AudioParam/коэффициентов. Плавно менять непрерывные параметры; перестройку выполнять безопасно, с проверкой циклов. Не допускать произвольной неконтролируемой обратной связи. Точный порядок DSP и влияние mute/DCA/solo на taps определяются отдельной таблицей, а не этой схемой.

Engine lifecycle: idle → starting → running / suspended → stopped / fault. Подтверждение appliedRevision отдельно от store revision. Telemetry: tapId, appliedRevision, sampleRate, sampleFrame/time, peak/RMS/GR/spectrum, validity. Невалидное измерение отличается от тишины. Metering с ограниченной частотой публикации, UI через requestAnimationFrame; аудиопоток не зависит от частоты UI. Реальный sample rate AudioContext и виртуальный clock X32 — разные сущности. Итоговый защитный gain/limiter отделён от моделируемого сигнального тракта и его измерений.

## 9. UI и обучение

UI — представление store/selectors + telemetry. 25 физических виртуальных фейдеров (16+8+Main) не равны 25 аудиоканалам: binding меняется по банкам, SOF и другим режимам. Отдельные transient gesture state (drag, pointer capture) не становятся независимыми значениями параметра. Энкодеры rotate/push, кнопки hold/release, LED и LCD получают общие bindings. Pointercancel/blur завершают моментарные действия безопасно.

Назначение, расположение и процедуры должны воспроизводить полноразмерную X32; точное визуальное оформление, масштаб и допустимая степень сходства требуют согласования (см. GEN-002/003 и AUD-013). Учебные подсказки — отдельный слой, отключаемый в строгом режиме. Сценарий задаёт исходный snapshot, аудиоресурсы, цели, условия измерения и критерии; оценивается состояние и фактический сигнал, а не только клики.

## 10. Открытые решения и аудит

- AUD-001: конфликт TAP в главах 04/08; будущие canonical outputTap/sendTap ID различны, старые ссылки сохраняются с chapter-qualified keys; оформить errata перед routing.
- AUD-002–005: owner/revision preview, insert position, HA/trim, точная DSP-цепь и taps — блокируют точную реализацию соответствующих операций.
- AUD-006–008: RTA режимы, DCA tap effects, приоритеты bindings — отдельные таблицы до реализации.
- AUD-009–012: FX ownership, recall/safe, cue ordering, virtual vs physical devices — до соответствующих этапов.
- AUD-013–017: визуальная точность, firmware/defaults, telemetry, utility, безопасное прослушивание — отдельные критерии и проверки.
- Delay analog output: модель главы 04 (виртуальное Out assignment до физического XLR patch) предпочтительна как временная архитектура; расхождение с главой 08 требует проверки, не считать исправленным фактом.
- Tap Tempo, точные диапазоны, firmware, factory defaults, аппаратные протоколы и DSP-аппроксимации остаются открытыми.
- Целевой профиль: полноразмерная X32, X-USB как исходная конфигурация из ТЗ; версия firmware не утверждена. Временный development profile не выдавать за заводской.

## 11. Приёмка этапа 00 и вход в этап 01

- A00-01: пять подсистем ТЗ имеют явные границы, единственный источник параметров и поток команд/телеметрии.
- A00-02: определены границы сериализации, идентичность сущностей и versioned profiles.
- A00-03: обозначены неизвестные параметры и аудит; архитектура не утверждает аппаратную точность.
- A00-04: задана целевая структура, стек и порядок поставок.
- A00-05: документ сохранён и доступен в репозитории; проверка пользователем ещё требуется.

Этап 01: создать минимальный Vite/JS каркас, реестр сущностей и параметров первой вертикали, development profile, createInitialState, state schema и unit-тесты количеств, уникальности ID, ссылочной целостности, отсутствия общих mutable defaults и сериализации. Расширять registry по главам с provenance. Полный каталог параметров не считать завершённым до трассировки. Без DSP, интерфейса консоли и заявления о готовности симулятора.
