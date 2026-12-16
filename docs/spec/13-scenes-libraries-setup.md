# Глава 13. Scenes, Libraries и Setup

Источник: Behringer X32 User Manual, стр. 17, 28–29, 36, 55–58, 60, 65–67. Требования к браузерному симулятору; проектные решения и неизвестные свойства отделены от подтверждённых функций.

## 13.1. Назначение
MEM-001 Scenes; MEM-002 Snippets; MEM-003 Cues; MEM-004 Show; MEM-005 Parameter Safe; MEM-006 Channel Safe; MEM-007 Scene Safes; MEM-008 Channel Presets; MEM-009 FX Presets; MEM-010 Routing Presets; MEM-011 глобальные настройки; MEM-012 автосохранение; MEM-013 импорт/экспорт; MEM-014 Undo; MEM-015 инициализация.

## 13.2. Объекты
Show организует данные мероприятия; Scene — снимок микшера с исключениями; Snippet — частичный снимок; Cue — событие со ссылками на Scene/Snippet; Preset — конфигурация подсистемы; Console State — живое состояние; Global Settings — настройки вне Scene согласно реестру. Библиотеки отдельно от Show (проектная модель). Изменение живого состояния не изменяет сохранённые объекты.

## 13.3. Аппаратный блок
SCB-001 VIEW открывает Scenes; SCB-002 PREV предыдущая доступная позиция; SCB-003 NEXT следующая; SCB-004 GO выполняет выбранную; SCB-005 UNDO отменяет поддерживаемый Recall; SCB-006 PREV/NEXT учитывают Skip; SCB-007 Current и Next различаются. Навигация не меняет микс. Режимы кнопок уточнить по прошивке.

## 13.4. Scene
Сохраняемые категории: HA, Config, Gate, Dynamics, EQ, Insert, Sends, Faders, Main, Bus/Matrix, DCA/Mute Groups, FX, Routing, metadata — только поля, подтверждённые реестром. p28: Link Preferences, Panning Mode, DCA Groups входят в Scene; остальные настройки Setup/Config не входят в пресеты и не инициализируются обычным сбросом.
SCN-001 снимок; SCN-002 слот; SCN-003 имя; SCN-004 примечание; SCN-005 редактирование; SCN-006 Recall; SCN-007 исключения; SCN-008 независимый снимок; SCN-009 USB import; SCN-010 USB export; SCN-011 Utility Copy/Paste; SCN-012 предыдущее состояние для Undo; SCN-013 синхронное обновление UI/DSP.
Scenes tab: enc1 rotate выбор/push Load; 2 слот/Save (имя, note); 3 выбор/Edit; 4 push Import; 5 push Export; 6 выбор Scene Safe/toggle.

## 13.5. Snippet
SNP-001 частичный снимок; SNP-002 выбор входов; SNP-003 выходов; SNP-004 FX; SNP-005 групп параметров; SNP-006 только выбранные данные; SNP-007 независимый Recall; SNP-008 совместно со Scene; SNP-009 остальные поля неизменны; SNP-010 имя и слот.
Enc1 выбор/Load; 2 слот/Save; 3–6 выбор каналов и параметров/checkbox. Точное распределение уточнить.

## 13.6. Cue
CUE-001 упорядоченный список; CUE-002 имя; CUE-003 ссылка Scene; CUE-004 ссылка Snippet; CUE-005 без Scene; CUE-006 без Snippet; CUE-007 новая позиция; CUE-008 подчинённая позиция; CUE-009 Skip; CUE-010 PREV/NEXT; CUE-011 GO; CUE-012 Current/Next; CUE-013 MIDI.
Home tab: enc1 выбор/GO; 2 выбор/Skip; 3 тип новой позиции/создание и имя; 4 Scene/назначение; 5 Snippet/назначение; 6 push Undo. Предлагаемый порядок Scene → Snippet, проверить на оригинале.

## 13.7. Safes
Scene Safe — исключение при сохранении конкретной Scene (p65). Parameter Safe — глобальная защита групп параметров при смене сцен (p66, также упоминает сохранение). Channel Safe — защита выбранных каналов при смене сцен. Не объединять эти три маски.
SAFE-001 отдельные маски; SAFE-002 Scene Safe исключает поля из снимка; SAFE-003 Parameter Safe защищает категории; SAFE-004 Channel Safe защищает объекты; SAFE-005 множественный выбор; SAFE-006 rotate перемещает фокус, push toggle; SAFE-007 ручное редактирование защищённого параметра доступно; SAFE-008 не включённые в снимок поля не изменяются; SAFE-009 совместная защита по объединению масок (проектное решение); SAFE-010 защита физического HA учитывает общий portId, неоднозначность требует проверки.
Parameter Safe, колонки enc1–4:
1 Input: HA, Configuration, EQ, Gate/Compressor, Insert, Groups, Fader/Pan/Mute/Mix Ons.
2 Input: Mix Sends 1–16.
3 Mix Buses: Mix Sends 1–16, Configuration, EQ, Compressor, Insert, Groups, Fader/Pan/Mute/Matrix Ons.
4 Console: Configuration, Solo, Routing, Output Patch.
Channel Safe, колонки enc1–6: 1 CH1–16; 2 CH17–32; 3 Aux1–8 и FX1L–4R; 4 Mix1–16; 5 Matrix1–6, LR, Center/Mono, DCA1–8; 6 FX1–8. Названия колонок 3/4 в тексте мануала противоречивы, сверить экран.
Предлагаемая модель: candidate patch = snapshot fields; eligible = candidate minus protected fields. Для Snippet и Preset действие глобальных safes не подтверждено; отдельная политика по типу Recall. Safe Main Levels отдельная системная защита.

## 13.8. Recall и Undo
RCL-001 валидация снимка до применения; RCL-002 вычисление патча по ID параметров; RCL-003 проверка применимых масок; RCL-004 атомарное логическое применение; RCL-005 синхронизация DSP/UI; RCL-006 Undo сохраняет предыдущие значения изменённых полей; RCL-007 неуспешная загрузка не меняет состояние; RCL-008 сглаживание DSP без опасных транзиентов; RCL-009 Training Log содержит источник и изменённые/защищённые поля. Это проектная архитектура, глубина Undo, поведение после ручного изменения и правила safes при Undo требуют проверки. Не обещать sample-accurate аппаратный Recall.

## 13.9. Libraries
LIB-001 Channel; LIB-002 Effects; LIB-003 Routing; LIB-004 выбор пресета; LIB-005 Load; LIB-006 слот Save; LIB-007 имя; LIB-008 Delete; LIB-009 import/export; LIB-010 выбор маски Channel; LIB-011 маска Routing; LIB-012 выбор FX Slot 1–8; LIB-013 совместимость типа цели; LIB-014 независимость пресета от живого состояния.
Channel recall mask: HA, Config, Gate, Compressor, EQ, Sends. Enc1 выбор категории/push toggle; 2 preset/Load; 3 slot/Save; 4 push Delete; naming enc4–6, push6 завершение. Effects enc1 выбор FX slot, имя/иконка текущего эффекта, остальное аналогично Channel. Routing mask: Channel Inputs, Analog Out, Aux Out, P16 Out, Card Out, AES50 Out, XLR Out; enc1 выбор/toggle, остальные аналогично Channel. HA recall действует на физический предусилитель, а не произвольный логический канал; если нет совместимой цели — не применять без валидации. Точные USB команды и заводские пресеты уточнить.

## 13.10. Setup
SET-001 Global; SET-002 Config; SET-003 Remote; SET-004 Network; SET-005 Scribble Strip; SET-006 Preamps; SET-007 Card (недоступна без карты).
Global: enc1 Shutdown/Reboot/Update Firmware rotate/push execute; 2 sample rate/clock select/confirm; 3 не описан; 4 initialize target/execute; 5 дата/время rotate значение/push поле; 6 LCD/LED brightness rotate/push выбор.
Config: enc1 preferences/select; 4 Link/Pan preferences/select; 5 bus preconfiguration/select. Точные списки проверить. Remote, Network, Card подробно в гл14.
Scribble Strip: enc1 объект (channel/bus/matrix/DCA); 2 цвет; 3 иконка; 4 preset name/confirm; 5 push edit name. Editor: 4 cursor/backspace; 5 character/insert; 6 charset/save & exit.
Preamps: enc1 блок 8 local/AES50; enc2–5 gain/48V; Layer Up/Down выбирают ряд 4. Enc6 checkbox/toggle: Lock Stagebox, HA Gain Split, HA Remote (четыре checkbox, четвёртая не названа в тексте). HA Gain Split: input strip управляет trim, HA gain только Setup/Preamps; HA Remote разрешает управление через AES50. Lock Stagebox блокирует фронтальные изменения S16. p57 называет trim и preamp gain неоднозначно; уточнить.
SET-008 виртуальная частота и clock отдельно от AudioContext; SET-009 смена sample rate требует reboot; SET-010 неверный внешний clock индицируется красным; SET-011 metadata синхронны со всеми strip; SET-012 HA Gain Split меняет binding, не значение; SET-013 pending settings до подтверждения; SET-014 системные настройки не меняют реальные настройки ОС.

## 13.11. Startup, Shutdown, Initialize
SYS-001 виртуальный power/boot; SYS-002 восстановление последнего состояния; SYS-003 Safe Main Levels опускает Main LRC при boot и защищает от повышения при Scene Recall; SYS-004 Safe Shutdown сохраняет состояние; SYS-005 автосохранение; SYS-006 HOME hold 3s lock/unlock; SYS-007 boot с удержанием Scenes/UNDO заводское состояние; SYS-008 Undo после такого boot восстанавливает прежнее; SYS-009 Initialize через Setup; SYS-010 виртуальный firmware update; SYS-011 USB View при boot запускает update mode; SYS-012 отсутствующий/повреждённый update оставляет update mode, обычный reboot без USB View возвращает нормальный boot.
Default patch p29: Local1–32→CH1–32, XLR1–14←Mix1–14, XLR15/16←Main L/R, Bus13–16→FX1–4, Monitor Source Main Stereo. Не выдумывать остальные заводские значения. p28/55 расходятся в расположении Initialize и clock. Safe Main Levels точное значение и правила уменьшения проверить. Firmware update только имитация, не исполнять загруженные файлы.

## 13.12. MIDI Scene Recall
MIDSC-001 входящий Program Change 1–100 при Enable MIDI Scene Recall; MIDSC-002 исходящие Program Change/Control Change/Note на Cue; MIDSC-003 channel/number/value/velocity; MIDSC-004 enc1 выбор Cue, enc3 тип, enc3–6 параметры (перекрытие в мануале уточнить); MIDSC-005 виртуальная шина MIDI; MIDSC-006 защита от циклических событий (проект). Индексация 0/1 и порядок отправки при Recall требуют проверки. Реальный Web MIDI отдельно гл14.

## 13.13. Сериализация и хранение
Предлагаемая модель: project{schemaVersion,consoleModel,firmwareProfile,liveState,globalSettings,show,libraries}; show{scenes,snippets,cues}; scene{id,slot,name,note,snapshot,saveMask}; snippet{id,slot,name,patch,selectionMask}; cue{id,order,parentId,name,sceneId,snippetId,skip,midi}; safes{parameterMask,channelMask}; runtime{undo,meters,dspHistory} отдельно.
Реестр параметров: stable ID, type, range, owner, persistenceScope, recallCategory, compatibility. Хранить значения по стабильным ID, не ссылкам на JS объекты. JSON с версией схемы, IndexedDB для локального хранения, file picker/download для виртуального USB, проверка типов/диапазонов/ссылок, миграции, атомарное сохранение. Не включать AudioNodes, DOM, телеметрию, аудиобуферы и runtime DSP в Scene. Аудиоматериалы учебных проектов отдельно. Нативные .scn/.snp/.shw не объявлять совместимыми до исследования форматов. Удалённые ссылки Cue показывать как невалидные, не применять молча. Обработка перезаписи слота и импорт конфликтов требуют UX проверки; проектное решение — явное подтверждение потенциально разрушительных действий.

## 13.14. Приёмка
AC-MEM-001 Save/Recall восстанавливает значения; 002 ручное изменение не меняет Scene; 003 NEXT не меняет DSP; 004 GO выполняет подготовленный Cue; 005 Skip пропускается PREV/NEXT; 006 Snippet меняет только маску; 007 Scene Safe исключает поле; 008 Parameter Safe защищает категорию; 009 Channel Safe защищает канал; 010 обе защиты работают совместно; 011 Undo возвращает изменённые поля; 012 Channel preset EQ-only не меняет HA; 013 Routing preset с маской не меняет другие патчи; 014 FX preset применяется к выбранному слоту; 015 metadata синхронны; 016 HA Gain Split меняет назначение gain; 017 Safe Main Levels не повышает Main при Recall; 018 HOME hold lock/unlock; 019 reboot восстанавливает сохранённое; 020 default patch соответствует p29; 021 invalid import без мутации; 022 export/import roundtrip; 023 MIDI recall выключен/включён; 024 Cue с отсутствующей ссылкой не выполняется молча; 025 виртуальный firmware update не запускает код; 026 sample rate change требует виртуального reboot.

## 13.15. Открытые вопросы
Ёмкости слотов, точный Show workflow, Cue numbering и режимы, Scene/Snippet precedence, действие safes на Snippet/Preset/Undo, HA shared protection, точные маски и defaults, глубина Undo, native formats, USB операции, заводские библиотеки, настройки Setup и четвёртая галочка Preamps, Safe Main Levels, точные MIDI mapping. Архитектура хранения, транзакции, JSON, IndexedDB и политика конфликтов — проектные решения. Следующая глава 14 USB/AES50/Remote.
