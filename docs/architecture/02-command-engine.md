# Этап 02. Command Engine и клиентская архитектура

Статус: реализован первый исполняемый командный слой. Основание: главы 01–05, 08, 11, 12, 13, 16 ТЗ и ARCH-001–006 этапа 00.

## 1. Уточнение архитектуры

Приложение — статические HTML/CSS/ES Modules. Node.js только для автоматизированных тестов, без серверного Node, npm-пакетов, Vite и сборки. package.json фиксирует ES Module mode для node:test, не является зависимостью браузера. Прежние scripts/build.mjs, scripts/serve.mjs и package-lock.json исключаются. Относительные пути поддерживают размещение в корне или в /x32/; .nojekyll отключает Jekyll. GitHub Pages: main / (root); включение Pages — отдельная настройка репозитория. Перенос тестов на GitHub Actions не является условием запуска приложения.

## 2. Реализованные модули

| Файл | Назначение |
|---|---|
| core/state/store.js | Неизменяемые снимки, dispatch, revisions, подписки, журнал |
| core/commands/commandRules.js | Формат, валидатор и чистый reducer |
| core/selectors/bindings.js | Адресация контроллеров и вычисляемые значения |
| core/state/index.js | Публичный API состояния |
| core/commands/index.js | Публичный API команд |
| core/selectors/index.js | Публичный API selectors |
| app/main.js + styles.css + index.html | Диагностический экран с управлением через store |
| tests/unit/commands.test.js | 19 тестов CE-001–019 |
| tests/unit/app-smoke.test.js | APP-001, проверка JS-подключения интерфейса на DOM stub |

Границы: core не обращается к DOM, AudioContext и IndexedDB. Store может принимать clock и обработчик ошибки наблюдателя; reducer чистый. Все пользовательские и будущие MIDI/учебные действия используют dispatch.

## 3. Контракт

```js
const store = createConsoleStore();
const result = store.dispatch({
  type: 'parameter.set',
  actor: 'user',
  targetId: 'in:01',
  parameterId: 'channel.faderDb',
  value: -10,
  expectedRevision: 0 // необязательно для прямой команды, обязательно для control.set
});
// { ok: true, status: 'accepted', revision: 1, eventId: 'event:1' }
```

Команда реализует одну атомарную транзакцию канонического состояния. Снапшоты глубоко заморожены, старые версии сохраняются неизменными; затронутые ветви копируются, остальные переиспользуются. Store изолирован от переданного при создании объекта. revision растёт строго на 1 только при изменении. No-op — запись журнала без новой ревизии. Ошибка валидации не мутирует state. Ошибка подписчика не откатывает принятую команду. Reentrant dispatch в callback запрещён, отклоняется без повторного вызова подписчиков. Реальное применение в DSP и appliedRevision появятся на этапе 03.

| Команда | Поля (дополнительно к type и actor) |
|---|---|
| parameter.set | targetId, parameterId, value |
| control.set | controlId, targetId, parameterId, value, expectedRevision |
| channel.select | targetId |
| bank.select | side, layer |
| sof.set | active, optional indicatorMode |
| project.restore | json |

actor: user, training, device, midi, system, replay. Expected revision опционален для прямых команд и обязателен для control.set. Unknown fields, неизвестный actor и команда отклоняются. Ошибка возвращает code/message, для import — до 10 причин проверки. Допустимость значения и targetType определяется registry этапа 01. Зарегистрированная команда не означает подключение физического оборудования или DSP.

### Контекстное управление

25 виртуальных полос: left:01…16, right:01…08, main. Дополнительные диагностические bindings: selected:level, selected:mute, selected:trim, selected:ha-gain. HA определяется физическим sourceId, trim логическим ID. HA Gain Split и автоматическое переключение Gain/Trim пока не реализованы. SELECT не допускает DCA как канал обработки. Банк не меняет ни канальные параметры, ни текущий SELECT. Правый Matrix/Main C в проектной модели: 1–6 Matrix, 7 Main C, 8 пусто; положение требует аппаратной сверки. Все фейдеры получают binding из единственного состояния; значения в UI отдельно не хранятся.

```js
const b = getControlBinding(store.getState(), 'left:01');
store.dispatch({
  type: 'control.set', actor: 'user',
  controlId: b.controlId, targetId: b.targetId,
  parameterId: b.parameterId, value: -5,
  expectedRevision: b.revision
});
```

Если с момента вычисления binding изменилось состояние, команда отклоняется STALE_REVISION. Если target/parameter не соответствуют текущему binding, STALE_BINDING. Для следующего шага движения фейдера UI получает свежую ревизию; устаревшие жесты не перенаправляются автоматически.

### Sends on Faders

В выбранной шине при левом входном слое каждый левый фейдер адресует send:sourceId>busId. В выбранном входном/aux/FX return канале при правом слое Bus каждый правый фейдер адресует ту же пару. Главный Main LR не меняет binding. При совместимой смене банка сохраняется режим, при несовместимой — отключается. Вход в SOF при неверном контексте отклоняется; это проектная политика до сверки прошивки. Длительное нажатие, точные LED-режимы и физические действия не проверены. Mute reasons вычисляются логическим OR групп и индивидуального mute, точные tap-эффекты остаются открытыми.

Пример: CH1 → Bus3 можно изменять либо через left:01 при SELECT Bus3, либо right:03 при SELECT CH1 и правом слое Bus1–8. Оба контроллера указывают на send:in:01>bus:03; основной фейдер канала и master Bus3 остаются неизменны.

### Журнал и импорт

Событие: eventId, actor, command summary, status, previousRevision, revision, changedPaths (массивы сегментов пути), errorCode, timestamp. Локальный кольцевой буфер логически ограничен (1000 событий по умолчанию), события доступны только для чтения. Raw JSON проекта, PCM, произвольные объекты в журнал не записываются; restore содержит только размер снимка, поэтому журнал пока не является самостоятельным полным replay. Clock можно инъектировать для детерминированных тестов.

project.restore сначала парсит и проверяет полную схему и SOF-контекст, затем применяет новый state; импортированная revision не заменяет локальную. Совпадающий снимок (игнорируя revision) — no-op. Лимит входного JSON — 4 Mi символов (интерфейс дополнительно ограничивает байты файла). Миграция схем, IndexedDB, native scenes и undo не реализованы. Команды routing.preview/commit, scenes, groups membership editing, solo, FX, oscillator и Training Engine пока не поддерживаются.

## 4. Приёмка

Локальный прогон 17.12.2026: Node.js 24.24.0, node --test.

| Набор | Проверки | Результат |
|---|---|---|
| ST-001–016 | Модель этапа 01 и регрессия | 16/16 Pass |
| CE-001–004 | Изоляция, заморозка, изменение, отказы, ревизии и события | 4/4 Pass |
| CE-005–010 | SELECT, банки, stale bindings, оба режима SOF, физический HA | 6/6 Pass |
| CE-011–015 | Атомарный restore, ошибки, подписчики, reentrancy, журнал | 5/5 Pass |
| CE-016–019 | Чистый reducer, предел ревизии, mute reasons, 100 смен банков | 4/4 Pass |
| APP-001 | Исполнение диагностического main.js, события формы и ревизии на DOM stub | 1/1 Pass |

Итог: 36/36. Проверен статический HTTP subpath — HTML и все JS/CSS отдаются байт-в-байт, синтаксис ES-модулей проверен. Chromium в среде отсутствует (есть оболочка, но нет бинарного файла), поэтому полноценный E2E браузера не выполнялся. APP-001 — unit smoke с минимальным DOM stub, не реальная browser-проверка. Сквозные IT-001–024 остаются Not Run как полные сценарии с аудио; их части модели/команд проверены отдельными тестами. Аппаратное соответствие X32 не заявляется.

Следующий этап 03: Audio Engine на Web Audio API — явный запуск/остановка AudioContext, тестовый источник с контролируемой амплитудой, первый именованный сигнальный тракт и измерения peak/RMS, применение аудиорелевантных команд с appliedRevision, защитный уровень прослушивания. Никаких серверных зависимостей.
