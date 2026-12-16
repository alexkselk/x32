# Этап 01. Console State — реализация v0.1

## Цель и объём

Реализовать первую вертикаль канонического реестра, начальный JSON-совместимый state, строгую валидацию и сериализацию. Дальнейшие подсистемы строятся поверх этого состояния. Опора: главы 01–05, 08, 11, 13–14 и аудит главы 16. Порядок разработки — [этап 00](00-project-architecture.md).

## Что реализовано

| Сущность | Количество |
|---|---:|
| Input | 32 |
| Aux, включая USB L/R | 8 |
| FX return (4 стереопары) | 8 |
| Mix Bus | 16 |
| Matrix | 6 |
| Main LR (стерео), Main C (моно) | 2 |
| Всего логических аудиоканалов | 72 |
| DCA (не аудиоканалы) | 8 |
| Mute Groups | 6 |
| FX processors | 8 |
| Local HA | 32 |
| Source → Mix Bus sends (48 × 16) | 768 |

Виртуальные порты имеют независимые ID, включая Local, Aux, AES50 A/B по 48 входов и 48 выходов на порт, Card 32×32, XLR, AES/EBU, P16, монитор и два разъёма Phones. Отдельно представлены фронтальные USB Playback L/R и Talkback. Наличие виртуального порта не означает подключение аппаратуры. HA AES50/Stagebox реализуем после появления внешних устройств; локальные HA связаны с портами, а не с каналами.

Базовая коммутация: Local 1–32 → CH 1–32; Aux 1–6 и USB L/R → Aux 1–8; FX1–4 → пары FX Return; Bus1–14 → Out1–14 → XLR1–14; Main L/R → Out15/16 → XLR15/16; Bus13–16 → FX1–4; monitor source Main LR. Это данные, не исполняемый аудиограф. Output assignments и физические XLR patch раздельны; точка отбора и output delay не моделируются на данном этапе.

## Структура кода

- src/core/registry/profile.js: профиль, версия схемы, представление -inf.
- src/core/registry/entities.js: идентичность сущностей, порты, пары посылов, перечисления банков.
- src/core/registry/parameters.js: 14 начальных определений параметров с владельцем, типом, диапазоном, единицей, scale, provenance и ссылками на ТЗ.
- src/core/state/initialState.js: createInitialState; отдельные console, session, management и manifest. Нет AudioNodes/DOM/runtime внутри снимка.
- src/core/state/validateState.js: структурная и ссылочная валидация, ограничения параметров, владельцев и контекста.
- src/core/state/serialization.js: serializeState/deserializeState, SnapshotError. Ошибка не меняет живой объект.
- src/app/main.js, index.html: оригинальная диагностическая страница, экспорт JSON; не полноценная консоль.
- tests/unit/state.test.js: исполняемые unit-тесты ST-001–016.

Каждая запись console.channels имеет стабильный id, type, label, signalChannels и parameters. Маршрут хранится только в console.routing.inputSources, а HA — только в console.headAmps[portId]. DCA/memberIds и Mute Group/memberIds отдельны. Массивы пересекающихся групп допускаются, дубли внутри группы отклоняются. Эффективный уровень/Mute не хранится и пока не рассчитывается. Выбран только допустимый логический канал; DCA не является SELECT-целью. Изменяемые уровни в банках не дублируются.

## Профиль и ограничения

Профиль x32-fullsize-development, version 1, schemaVersion 1; firmware = null. Все диапазоны и стартовые значения в registry — предварительные проектные значения, а не factory defaults. В частности фейдеры и sends стартуют в "-inf", DCA в 0 dB, HA в 0 dB, Phantom off, assign LR off. Строка "-inf" допустима только для параметров уровня. Неподдерживаемые поля и версии отвергаются, не теряются при импорте. Значения из глав, где поведение не подтверждено, не выдаются за эмуляцию железа.

Зарегистрированы level/mute, pan, main assign, input trim/polarity, local HA/phantom, DCA/mute group и send level/mute/tap. Tap enum — проектная раздельная классификация SendTap, без исполнения DSP; subgroup не считается отдельной физической точкой. Параметры EQ/dynamics/insert, matrix sends, links, расширенная коммутация, LCD metadata, полноценный SOF, screen navigation, recall, реальные устройства и учебные сценарии добавляются при соответствующих этапах. management и manifest пока пусты, schema строго отвергает непредусмотренное содержимое; миграция старых схем не нужна до появления второй версии.

Профиль имеет типы и диапазоны только для первой вертикали. Допускаются простые переназначения источников и выходов в валидируемом снимке; команды preview/commit и runtime semantics ещё отсутствуют. createInitialState возвращает независимые обычные JS-объекты; их иммутабельный store, атомарные команды, revision handling, журнал и эффекты — этап 02. Unit-проверки кандидатов не являются тестами UI-операций или DSP.

## Запуск и проверка

```bash
npm ci --offline
npm test
npm run build
npm start
```

В текущем окружении отсутствуют установленные Vite/Vitest и offline cache; сетевой доступ к npm registry не предусмотрен. Поэтому временно выбраны нативные ES-модули, стандартный node:test и минимальный localhost HTTP server, без зависимостей. Build копирует HTML и исходные модули в dist/. package-lock.json зафиксирован. Переход на Vite/Vitest можно выполнить позже без изменения core API. Playwright/CI ещё не добавлены.

## Отчёт о приёмке этапа 01

Локальный прогон 17.12.2026 (Node.js 24.24.0, npm 11.21.3):

| Тест | Проверка | Результат |
|---|---|---|
| ST-001 | Количества, Main stereo/mono, DCA вне аудиоканалов | Pass |
| ST-002 | Входы/выходы и локальные HA | Pass |
| ST-003 | 768 уникальных посылов и ссылки | Pass |
| ST-004 | Исходный patch | Pass |
| ST-005 | Раздельный HA/Trim в снимке при переназначении | Pass |
| ST-006 | Независимые экземпляры и вложенные параметры | Pass |
| ST-007 | Валидация начального state, профиль и безопасный уровень | Pass |
| ST-008 | Уникальность параметров, типы и области доступности | Pass |
| ST-009 | JSON roundtrip, -inf | Pass |
| ST-010 | Допустимые SELECT-цели | Pass |
| ST-011 | Независимость банков в state | Pass |
| ST-012 | Ошибочная маршрутизация | Pass |
| ST-013 | Невалидные значения/версии/JSON | Pass |
| ST-014 | Лишние/пропущенные поля, IDs, runtime | Pass |
| ST-015 | Невалидное членство, дубли, пересечения DCA/Mute/Solo | Pass |
| ST-016 | Ошибка сериализации без мутации | Pass |

16/16 unit tests passed. Static build прошёл; импорт модуля из dist и валидация прошли. HTTP smoke: HTML и все JS-модули отдаются байт-в-байт; неразрешённые и отсутствующие пути возвращают 404. node --check для модулей прошёл. Полный browser smoke не выполнен: оболочка chromium установлена, но исполняемый файл браузера отсутствует. Диагностическая страница не считается E2E-проверенной. IT-001–024 из главы 16 пока Not Run как полные сквозные тесты, аппаратная точность не проверялась.

Следующий этап 02: защищённый store с revision, dispatch и atomic update, параметрические команды и validation, channel.select/bank.select, selectors/bindings, журнал и импорт как атомарная команда. Проверить invalid/no-op/accepted commands, отсутствие прямой мутации store и stale binding. Persistence в этом этапе начнётся с versioned snapshots; IndexedDB позднее.
