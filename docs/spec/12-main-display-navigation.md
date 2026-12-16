# Глава 12. Main Display и навигация

Проект: X32 — учебный браузерный симулятор на JavaScript.
Источник: Behringer X32 User Manual, стр. 6, 15, 43–46, 50, 55, 60; разделы 2.3, 7.1, 7.2, 7.3, 7.5, 7.9.

## 12.1. Назначение
Центральный дисплей — контекстное расширение аппаратных органов управления, а не независимый микшер. Все представления используют единое состояние.

| ID | Требование |
|---|---|
| DSPUI-001 | Центральный цветной дисплей |
| DSPUI-002 | Шесть контекстных push-энкодеров |
| DSPUI-003 | Восемь кнопок категорий |
| DSPUI-004 | Page Select Left/Right |
| DSPUI-005 | Layer Up/Down |
| DSPUI-006 | Контекстные переходы VIEW |
| DSPUI-007 | Контекстные функции Utility |
| DSPUI-008 | Синхронизация экранных и аппаратных органов |
| DSPUI-009 | Обычная навигация не изменяет аудиопараметры |

## 12.2. Структура
Три области по мануалу: Global Screen Elements, Main Content (включая вкладки), Rotary Encoder Elements. Верхняя строка постоянна; основное содержимое зависит от страницы; нижняя строка содержит шесть слотов Rotate/Push. Графики и измерители являются отображением состояния, не отдельными параметрами. Прямое редактирование графиков допускается только как явно обозначенное учебное расширение.

## 12.3. Global Screen Elements

| ID | Элемент |
|---|---|
| GSE-001 | Номер выбранного канала |
| GSE-002 | Имя канала |
| GSE-003 | Цвет |
| GSE-004 | Иконка |
| GSE-005 | Номер шоу |
| GSE-006 | Номер и название сцены |
| GSE-007 | Имя активного USB-файла |
| GSE-008 | AES50-A: устройство и валидность соединения |
| GSE-009 | AES50-B: устройство и валидность соединения |
| GSE-010 | Частота дискретизации |
| GSE-011 | Источник clock |
| GSE-012 | Валидность clock |
| GSE-013 | Время HH:MM:SS |

Clock: L — Internal, A — AES50-A, B — AES50-B, C — X-USB. Индикаторы отражают виртуальное оборудование. Частоту виртуальной консоли хранить отдельно от фактической частоты AudioContext. Не изображать реальное соединение при отсутствии оборудования.

## 12.4. Категории
HOME, METERS, ROUTING, SETUP, LIBRARY, EFFECTS, MUTE GRP, UTILITY. Последние две контекстны.

| ID | Требование |
|---|---|
| CAT-001 | Кнопка открывает соответствующий экран |
| CAT-002 | Активная категория подсвечена |
| CAT-003 | Page Select Left/Right меняют вкладки |
| CAT-004 | Активная вкладка выделена |
| CAT-005 | Layer Up/Down меняют наборы энкодеров внутри вкладки |
| CAT-006 | Слой энкодеров независим от слоя фейдеров |
| CAT-007 | Недоступный слой не переключается |
| CAT-008 | Page Select подтверждает/отменяет в соответствующих диалогах |

## 12.5. VIEW
Config/Preamp → HOME/Config; Gate → HOME/Gate; Dynamics → HOME/Dynamics; Equalizer → HOME/EQ; Bus Sends → HOME/Sends; Main Bus → HOME/Main; Monitor → Monitor; Talkback → Monitor/Talkback; USB Recorder → USB; Assign → Assign; Scenes → Scenes.

| ID | Требование |
|---|---|
| VW-001 | Зарегистрированная цель каждой VIEW |
| VW-002 | Открытие соответствующей страницы |
| VW-003 | Канальные страницы используют selectedChannel |
| VW-004 | VIEW не меняет DSP |
| VW-005 | VIEW обновляет назначения энкодеров |
| VW-006 | Глобальные настройки поведения VIEW/SELECT |
| VW-007 | Assign Jump to Page использует общий механизм навигации |

Политику восстановления последней вкладки и конкретную цель Talkback проверить.

## 12.6. Энкодеры
Верх слота — Rotate, низ — Push. Независимые действия. Continuous — изменение числа; Enum — выбор значения; Pending Selection — предварительный выбор и подтверждение; Toggle — переключение; Command — команда; Navigation — переход; Unavailable — отсутствие действия.

| ID | Требование |
|---|---|
| ENC-001 | Шесть экранных энкодеров |
| ENC-002 | Независимые Rotate/Push |
| ENC-003 | Контекстные назначения |
| ENC-004 | Название и текущее значение |
| ENC-005 | Единицы |
| ENC-006 | Числовые параметры |
| ENC-007 | Перечисления и списки |
| ENC-008 | Переключатели |
| ENC-009 | Команды и подтверждения |
| ENC-010 | Недоступная функция не меняет состояние |
| ENC-011 | Диапазон и шаг целевого параметра |
| ENC-012 | Обновление привязок при смене контекста |

Pending Selection хранить отдельно от применённого значения. Пример: вращение выбирает источник, нажатие подтверждает патч.

## 12.7. HOME
Вкладки Home, Config, Gate, Dynamics, EQ, Sends, Main. Детали обработки — главы 5–8. Home отображает обзор тракта выбранного входного/выходного канала.

| Энкодер | Layer 1 Rotate | Layer 1 Push | Layer 2 Rotate | Layer 2 Push |
|---|---|---|---|---|
| 1 | Gain/Trim | Link | Выбор канала | 48V |
| 2 | Gate Threshold | Gate On/Off | — | Polarity |
| 3 | Insert Position | Insert On/Off | DCA 1–8 | Assign DCA |
| 4 | Dynamics Pre/Post EQ | EQ On/Off | Mute Group 1–6 | Assign MG |
| 5 | Dynamics Threshold | Dynamics On/Off | — | Solo |
| 6 | Pan | Main LR Assign | Fader | Mute |

Insert Position: p46 говорит pre/post-fader, p47 — pre/post EQ/compressor; не вводить второе независимое состояние, уточнить по прошивке. Недоступные для типа канала действия блокируются. Выбор канала через энкодер 1 Layer 2 эквивалентен SELECT.

## 12.8. METERS
| ID | Вкладка | Содержимое |
|---|---|---|
| MTR-001 | Channel | Уровни и фейдеры 32 входов, Gate/GR (мануал указывает 16, охват уточнить) |
| MTR-002 | Mix Bus | Уровни, фейдеры, GR 16 Bus, 6 Matrix, Main LR/C |
| MTR-003 | Aux/FX | 6 Aux sends, 8 Aux returns, 4 стерео FX returns |
| MTR-004 | In/Out | 32 входа, 8 Aux returns, 6 Aux sends, 2 digital out, Monitor, 16 analog out, P16 |
| MTR-005 | RTA | Спектр выбранного источника |
| MTR-006 | Main LR | Два 24-сегментных измерителя |
| MTR-007 | M/C SOLO | Моношина либо активный Solo |
| MTR-008 | Все | Измерения из Audio Engine, не из положения фейдера |
| MTR-009 | Все | Переключение вкладок не останавливает аудио |

Проектная модель: peakDbFS=20*log10(max(abs(samples))); rmsDbFS=20*log10(sqrt(mean(samples²))). Нулевой сигнал = -Infinity. Не утверждать, что оригинал использует именно эти окна/баллистику. GR из фактического DSP, фейдер из состояния. Частота обновления UI, шкалы, peak hold, clip threshold и точки съёма требуют проверки.

## 12.9. RTA
Дополняет главы 7 и 9. Общий анализатор с отдельными представлениями.

| ID | Требование |
|---|---|
| RTAUI-001 | Channel EQ defaults: Pre EQ checkbox, Spectrograph |
| RTAUI-002 | GEQ defaults: Use RTA Source, Post GEQ, Spectrograph |
| RTAUI-003 | Solo Priority заменяет источник на Solo при активности |
| RTAUI-004 | Dedicated RTA: bargraph/spectrograph, независимый режим |
| RTAUI-005 | Spectrograph dedicated RTA: окно 10 секунд |
| RTAUI-006 | Auto Gain и ручной gain |
| RTAUI-007 | Прозрачность EQ overlay; 0% скрывает |
| RTAUI-008 | Pre/Post EQ для overlay |
| RTAUI-009 | Источник: выбранный канал, monitor или фиксированный канал |
| RTAUI-010 | RTA gain и прозрачность не меняют звук |

Энкодеры: 1 Rotate выбирает одну из 6 галочек, Push переключает; 2 Push меняет bar/spectrograph dedicated RTA; 3 не описан; 4 Rotate gain, Push Auto Gain; 5 Rotate прозрачность, Push Pre/Post EQ; 6 Rotate источник. Точные значения и подтверждение источника уточнить. При Solo Priority хранить базовый источник и вычислять effectiveSource; после снятия Solo восстановить базовый.

## 12.10. MUTE GRP и UTILITY
MUTE GRP временно заменяет нижние шесть слотов управлением группами, сохраняет основное содержимое; повторное нажатие восстанавливает прежние слоты. Push 1–6 переключает группы (глава 11).

UTILITY — дополнение текущей страницы, не независимый экран; подсвечивается вместе с исходной категорией.

| Контекст | Utility |
|---|---|
| Channel Preamp | Library / Channel |
| USB | Select Folder |
| Scenes | Copy/Paste/Load/Save |
| Routing | Library / Routing |
| Effects | Library / Effects |
| Monitor/Talkback, Assign, Meters, Setup, Library | Нет функций |

EQ copy/paste/reset и иные контекстные действия из ранних разделов требуют сверки с 7.9. Не придумывать отсутствующие функции.

| ID | Требование |
|---|---|
| CTX-001 | MUTE GRP сохраняет основной экран |
| CTX-002 | Push 1–6 управляет группами |
| CTX-003 | Повторное нажатие восстанавливает слоты |
| CTX-004 | Utility определяется исходным контекстом |
| CTX-005 | Utility и исходная категория подсвечиваются |
| CTX-006 | Нет функции — нет изменения состояния |
| CTX-007 | Возврат из контекстного режима восстанавливает исходную страницу (проектное решение, проверить) |

## 12.11. Архитектура
Предлагаемое UI state: screenId, tabId, encoderLayer, overlayId, utilityOrigin, selectedChannelId (ссылка на общий selection), pendingSelections, modal, focus. Реестр страниц: screenId, tabs, layerCount, renderModel, encoderBindings, utilityAction, availability. Binding: rotateActionId, pushActionId, targetResolver, label, valueFormatter, availability. Реестр параметров: parameterId, unit, range, step, read, command. UI не хранит дубли аудиопараметров.

Событие → разрешение текущей привязки → проверка доступности → команда → обновление Console State → DSP и все представления → Training Log. Навигационные события обновляют только UI state, кроме явно заданных побочных эффектов (например Solo Follows Select). При модальном диалоге Page Select выполняет подтверждение/отмену, а не обычную навигацию. Pending selections привязаны к странице, слоту и целевому объекту; при смене контекста не применять автоматически (проектное решение). UI отрисовывается независимо от аудиопотока; измерения передаются через ограниченный по частоте поток телеметрии.

## 12.12. Приёмочные тесты
| ID | Действие | Ожидание |
|---|---|---|
| AC-DSPUI-001 | HOME → EQ VIEW | HOME/EQ, параметры выбранного канала |
| AC-DSPUI-002 | SELECT другого канала | Верхняя строка, strip, экран и bindings синхронны |
| AC-DSPUI-003 | Page Left/Right | Меняется вкладка, DSP неизменен |
| AC-DSPUI-004 | Layer Down/Up на HOME | Меняется набор слотов, фейдерные банки неизменны |
| AC-DSPUI-005 | Rotate/Push одного энкодера | Независимые действия |
| AC-DSPUI-006 | Предварительный выбор источника | До Push маршрутизация неизменна |
| AC-DSPUI-007 | Сменить канал при pending | Старый выбор не применяется к новому |
| AC-DSPUI-008 | Недоступный параметр | Нет мутации |
| AC-DSPUI-009 | MUTE GRP дважды | Основной экран сохранён, слоты восстановлены |
| AC-DSPUI-010 | Utility на Routing | Library/Routing |
| AC-DSPUI-011 | Utility на Meters | Нет неописанной команды |
| AC-DSPUI-012 | Сигнал и фейдер при неизменном положении | Meter отражает реальный сигнал |
| AC-DSPUI-013 | Solo включить/снять | M/C SOLO и RTA Solo Priority переключаются и восстанавливаются |
| AC-DSPUI-014 | RTA gain/overlay | Звук неизменен |
| AC-DSPUI-015 | Jump to Page | Общая навигация без мутации DSP |
| AC-DSPUI-016 | Диалог подтверждения | Page Select не переключает вкладку |

## 12.13. Открытые вопросы
Целевая прошивка, точная геометрия, правила запоминания вкладок и слоёв, границы навигации, приоритет VIEW/SELECT, возврат Utility, охват Gate/GR на Meters, баллистика/шкалы/точки съёма, RTA FFT/окна/Auto Gain/источники, Insert Position, точные диалоги. Архитектура реестров, отмена pending при смене контекста, независимая телеметрия и модель измерений — проектные решения, не подтверждённая внутренняя реализация X32.

Следующая глава: 13. Scenes, Libraries и Setup.
