# Глава 15. Training Engine — учебная подсистема

Проект X32, JS в браузере. Источники: главы 01–14 и практические сценарии Topic Guide X32. Вся учебная подсистема — проектное расширение, не функция оригинального X32.

## 15.1. Концепция
Четыре уровня компетенции: интерфейс, функциональность, сигнальная архитектура, звукорежиссура. Технический результат не равнозначен художественной оценке.
TRN-001 свободная работа; 002 пошаговое обучение; 003 упражнения; 004 концертные сценарии; 005 неисправности; 006 экзамен; 007 автоматическая проверка; 008 анализ действий; 009 анализ аудио; 010 подсказки; 011 прогресс; 012 повтор; 013 конструктор; 014 импорт/экспорт; 015 независимость от UI; 016 альтернативные корректные решения.

## 15.2. Режимы
Free Practice (без обязательных целей), Guided Learning (инструкции/подсветка), Exercise (самостоятельное решение), Live Simulation (события и время реакции), Assessment (без подсказок, итоговый разбор).
MODE-TRN-001 пять режимов; 002 единая поверхность; 003 единый Audio Engine; 004 доступность подсказок; 005 ограничения задания; 006 скрытие ответов; 007 отсутствие искусственных ограничений контролов по умолчанию; 008 отдельные учебные настройки.

## 15.3. Архитектура
Scenario Registry, Scenario Runner, Objective Engine, Event Scheduler, Fault Engine, Event Recorder, Audio Analyzer, Evaluation Engine, Hint Engine, Debriefing Engine, Progress Tracker, Scenario Editor.
TARCH-001 единый Console State; 002 подписка на состояние; 003 подписка на команды; 004 топология; 005 измерения; 006 мутации через Command API; 007 независимость от DOM; 008 отключаемость; 009 версии; 010 воспроизводимость.

## 15.4. Сценарий
Scenario {id,version,title,description,difficulty,competencies,prerequisites,initialConsoleState,initialEnvironment,audioAssets,objectives,constraints,events,faults,hints,evaluationRules,timeLimit,randomSeed}.
Изолированная учебная сессия; исходные сцены, коммутация, HA, обработка, аудио, faults, FOH/Monitor, transport. READY→RUNNING↔PAUSED→EVALUATING→COMPLETED→DEBRIEFING; ABORTED и причина завершения/таймаут.
SCN-TRN-001 ID/version; 002 метаданные; 003 начальный state; 004 топология; 005 assets; 006 цели; 007 ограничения; 008 события; 009 faults; 010 seed; 011 время; 012 pause по режиму; 013 reset; 014 совместимость; 015 изоляция проекта; 016 завершение/отмена.

## 15.5. Objective Engine
Проверка результата, а не конкретного UI пути, кроме упражнений на конкретный орган управления. Типы: State, Routing, Topology, Audio, Action, Sequence, Temporal, Invariant, Manual Review. Операторы EQ/NEQ/GT/GTE/LT/LTE/BETWEEN/AND/OR/NOT/EXISTS/REACHABLE/STABLE_FOR. Пример CH01→Bus01 reachable, PRE_FADER, RMS -30..-12 dBFS 2s (условие конкретного задания). Проверка независимости pre-fader на идентичном сигнале до/после изменения фейдера в изолированном тестовом графе.
OBJ-001 параметры; 002 routing; 003 topology; 004 audio; 005 команды; 006 последовательности; 007 логика; 008 диапазоны; 009 допуск; 010 время; 011 инварианты; 012 альтернативы; 013 обязательные/дополнительные; 014 частичное выполнение; 015 изолированные probes; 016 ручная оценка; 017 повторная проверка; 018 insufficient data.

## 15.6. Audio Analyzer
AMET-001 Sample Peak dBFS; 002 RMS dBFS; 003 True Peak dBTP; 004 Loudness LUFS; 005 Crest Factor dB; 006 GR dB; 007 clipping count; 008 spectrum; 009 band energy; 010 noise floor; 011 stereo correlation; 012 balance; 013 delay ms; 014 presence; 015 SNR; 016 dropouts. True Peak/LUFS по соответствующим алгоритмам (ITU-R BS.1770), не подмена RMS. Именованные taps; технические критерии отдельно от художественных. Пример gain staging: тестовый peak -42 dBFS, цель -18..-6, не универсальная норма.
ANL-TRN-001 реальный сигнал; 002 независимо от select; 003 окно; 004 taps; 005 тестовые сигналы; 006 музыка; 007 до/после; 008 тишина не даёт ложный pass; 009 техническое/художественное; 010 измерения до защитного выходного лимитера.

## 15.7. Fault Engine
Неисправность — изменение состояния или модели внешнего устройства, не декоративный индикатор. Каталог: отключённый микрофон, неверный patch, отсутствующий phantom для требующего его источника, низкий/высокий gain, polarity, gate, mute, DCA/mute group, Main Assign, неверный tap, FX return, output patch, AES50 disconnect, clock loss, DAW stopped, USB missing, неисправный кабель, feedback (безопасная ограниченная модель), неисправный усилитель. Разделить симптом, причину, способ обнаружения, исправление. Несколько причин одного симптома; аппаратный дефект не исправляется EQ. Fault {id,type,target,trigger,parameters,visibility,recoverable,clearCondition}. 
FLT-TRN-001 реальные последствия; 002 независимые причины; 003 несколько faults; 004 скрытая причина; 005 диагностические признаки; 006 исправимые/неисправимые на пульте; 007 восстановление; 008 fault log; 009 seed; 010 безопасный feedback; 011 отказ внешнего устройства; 012 не раскрывать ответ через UI.

## 15.8. Event Scheduler
Event {id,trigger,conditions,actions,repeatPolicy,priority}. Триггеры: elapsed time, transport position, user action, objective reached, state predicate, seeded random, instructor. События: начало песни, запрос музыканта, смена уровня источника, отключение, изменение clock, cue, смена состава. Время сценария и audio timeline раздельны, пауза согласно режиму; стабильный порядок одновременных событий, защита от повторного срабатывания.
EVT-TRN-001 таймер; 002 transport; 003 action; 004 objective; 005 predicate; 006 seeded random; 007 instructor; 008 однократность/повтор; 009 порядок; 010 pause policy; 011 event log; 012 отмена при завершении.

## 15.9. Event Recorder
EventRecord {sequence,scenarioTimeMs,audioTime,actor,commandId,targetId,before,after,status,origin}. Actor user/scenario/system/instructor; логировать принятые и отклонённые команды, не каждый mousemove; группировать жесты, сохранять значимые промежуточные опасные состояния. Снимки + события для реконструкции; DSP runtime отдельно, точное аудио-воспроизведение не гарантируется без исходных assets и одинакового движка.
LOG-TRN-001 последовательность; 002 время; 003 actor; 004 before/after; 005 origin; 006 rejected; 007 группировка; 008 snapshots; 009 replay state; 010 экспорт; 011 локальность/приватность; 012 не считать автоматические события действиями ученика.

## 15.10. Evaluation Engine
Цели имеют weight, mandatory, score 0..1, status pending/pass/fail/insufficient/manual. Базовый score=100*sum(w*s)/sum(w) по автоматически оцениваемым целям; незавершённые обязательные цели блокируют pass; insufficient/manual не скрывать и не выдавать финальный pass до проверки. Penalties отдельно, только явно заданные, не двойное наказание за одну ошибку. Пример 40 routing+30 audio+20 invariants+10 workflow, scores 1,.8,1,.5 => 89. Скорость не оценивается по умолчанию. Не штрафовать альтернативный маршрут, исправленную ошибку, лишний SELECT, если не задано. Критические нарушения безопасности могут блокировать pass независимо от балла, по правилам сценария. 
EVAL-001 веса; 002 partial; 003 mandatory; 004 threshold; 005 penalties; 006 critical gate; 007 отсутствие скрытых штрафов; 008 time optional; 009 hints optional; 010 insufficient; 011 manual; 012 explainable breakdown; 013 deterministic score; 014 final snapshot.

## 15.11. Hint Engine
Уровни: концептуальная подсказка, направление диагностики, указание раздела, подсветка контрола, демонстрация решения. Учитывать текущее состояние, не раскрывать fault автоматически. Guided допускает подсветку; Exam запрещает подсказки. Демонстрация не меняет state без явного согласия, помечает assisted. 
HINT-001 контекст; 002 уровни; 003 подсветка; 004 проверка актуальности; 005 журнал; 006 ограничения режима; 007 assisted; 008 отсутствие скрытых мутаций.

## 15.12. Debriefing
Отчёт: цели, фактические/ожидаемые значения, баллы, причины ошибок, timeline, сравнение начального/финального state, signal path, измерения, рекомендации, повтор. Отдельно ошибка и её последствия, без ложной причинности. Replay на копии состояния.
DEB-001 цели; 002 значения; 003 timeline; 004 ошибки; 005 последствия; 006 state diff; 007 audio metrics; 008 replay; 009 рекомендации; 010 экспорт.

## 15.13. Учебная программа
Уровни L1 интерфейс/patch/gain; L2 EQ/gate/dynamics; L3 sends/SOF/FX/DCA/mute/monitor; L4 matrix/crossover/delay/scenes/USB; L5 AES50/FOH-Monitor/clock/remote/troubleshooting/live.
Примеры заданий: микрофон без сигнала; gain staging; HPF; gate барабана; compressor вокала; монитор pre-fader; FX send-return; DCA без изменения относительного баланса; stereo LR; matrix delay; scene safe; USB record; virtual soundcheck; AES50 split; концертный fault. 
CUR-001 компетенции; 002 prerequisites; 003 difficulty; 004 каталог; 005 независимые упражнения; 006 комплексные; 007 варианты; 008 повтор; 009 отсутствие обязательной линейности в free practice.

## 15.14. Комплексный сценарий
LIVE-001 клубный концерт: Kick, Snare, Bass, Guitar, Keys L/R, Lead Vox, Back Vox; S16→X32 AES50 A, PA Main LR, Bus1 vocal monitor, Bus2 drummer, FX1 reverb. Исходно неверный patch вокала, монитор post-fader, FX return muted. Цели: исправить patch, обеспечить pre-fader monitor, вывести вокал в LR, настроить reverb, сохранить сцену. События: запрос +3dB вокала в Bus1, изменение FOH фейдера (проверка независимости), потеря кабеля AES50 (восстановить виртуальное соединение), финальный cue. Веса 25 routing,25 monitor,20 audio,15 fault recovery,15 scene. Тестовые уровни/допуски задаются с assets, не универсальные. Художественный микс — manual review. Таймер только если включён. Не требовать включать 48V без необходимости.

## 15.15. Scenario Editor
Формы метаданных, snapshot, topology, assets, objectives, events, faults, hints, scoring, preview, validation, import/export. Декларативный JSON, без eval/произвольного JS, schema validation, проверка ссылок, диапазонов, циклов зависимостей, доступности assets и непротиворечивости; невозможность доказать решаемость всех сценариев автоматически. Версионирование и миграции.
EDIT-TRN-001 metadata; 002 snapshot; 003 topology; 004 assets; 005 objectives; 006 events; 007 faults; 008 hints; 009 scoring; 010 preview; 011 validation; 012 import/export; 013 version; 014 safe declarative DSL; 015 author test run.

## 15.16. Progress and assets
Progress {learnerId,scenarioId,scenarioVersion,attemptId,startedAt,finishedAt,result,competencies,hintsUsed}. IndexedDB local first, экспорт/импорт, удаление истории, без обязательной регистрации. Компетенция не равна числу прохождений. Assets manifest {id,uri,hash,channels,sampleRate,duration,license,mapping}; синхронные stems, разрешённые лицензии, missing asset blocks relevant assessment, synthetic test signals. 
PROG-001 attempts; 002 best/latest; 003 competency mapping; 004 assisted distinction; 005 version; 006 local storage; 007 export/import; 008 delete; 009 no mandatory account.
ASSET-001 manifest; 002 sync; 003 mapping; 004 metadata; 005 hash; 006 license; 007 missing error; 008 synthetic signals; 009 cache quota.

## 15.17. Acceptance
AC-TRN-001 free mode unaffected; 002 same state all modes; 003 isolated initial snapshot; 004 repeat seed; 005 alternative SOF/encoder/screen pass; 006 action-specific task distinguishes; 007 routing without signal not audio pass; 008 actual signal metrics; 009 silence insufficient; 010 temporal stable condition; 011 invariant fails after regression; 012 probe no state mutation; 013 fault changes graph; 014 multiple causes; 015 external fault repair; 016 deterministic events; 017 pause policy; 018 event actor separation; 019 rejected command log; 020 replay state; 021 weighted score 89 example; 022 mandatory fail blocks pass; 023 insufficient/manual pending; 024 exam no hints; 025 assisted marker; 026 debrief trace; 027 invalid JSON rejected; 028 arbitrary JS rejected; 029 missing assets; 030 import/export; 031 versioned progress; 032 safe feedback/output; 033 user project unchanged; 034 full live scenario; 035 audio analysis before safety limiter.

## 15.18. Open questions
Difficulty calibration, exact score weights and thresholds, time limits, audio corpus/licensing, hardware validation, subjective assessment rubrics, performance on low-end devices, instructor/multiuser/cloud optional. Proposed local-first, declarative DSL, five modes, isolated probes, scoring and curriculum require approval. No implementation or empirical validation yet. Next chapter 16 Integration Tests and cross-chapter audit.
