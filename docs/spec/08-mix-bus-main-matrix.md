# Глава 08. Mix Bus, Main Bus и Matrix
Источники: X32 Preliminary User Manual, стр. 11, 13, 30–34, 49, 55; разделы 2.1, 5.6, 5.9, 5.14, 7.2.6–7.2.7.

## 8.1. Архитектура
BUS-001–010: 16 Mix Buses; независимый stereo Main LR; независимый mono Main C/M; 6 Matrix; Main независим от Mix Bus; Matrix принимает только Mix Bus и Main LRC; нет прямых input-to-matrix sends; логическая шина не физический выход; выход определяется Routing; смена выхода сохраняет микс.

## 8.2. Суммирование
MIXBUS-001–009: независимый сумматор, уровень каждого send, send mute, master fader, bus mute, solo, DSP, линейное суммирование, отсутствие автоматической нормализации.
b_j[n]=sum(x_i,t[n]*g_ij*m_ij); g=10^(L/20), -Infinity dB -> 0. m=0 при mute, иначе 1. Модель проектная.

## 8.3. Signal Tap
TAP-001–005: Pre-EQ, Post-EQ, Pre-Fader, Post-Fader, Sub-Group (режим назначения, не отдельная физическая точка).
TAP-006–010: pre-fader независим от фейдера, post-fader зависит; pre-EQ не зависит непосредственно от EQ, post-EQ зависит; смена tap сохраняет уровень send. Отдельные узлы аудиографа, не компенсация фейдера. Точные позиции Gate/Dynamics/Insert/Mute требуют проверки.

## 8.4. Subgroup
SUB-001–008: Mix Bus как подгруппа; назначение канала; unity gain send; зависимость от channel fader; master управляет суммой; DSP после суммирования; назначение в Main LR; раздельное хранение прямого Main Assign и subgroup assign (проектное решение). DCA не суммирует аудио, в отличие от Aux/Subgroup. Автоматическое изменение Main Assign не подтверждено.

## 8.5. Конфигурация
BCFG-001–006: глобальные пресеты шин; индивидуальная конфигурация bus; индивидуальная настройка tap; пресет изменяет маршрутизацию; параметры остаются редактируемыми; синхронизация Sends/Config/Setup. Стр. 11 и 32 расходятся в названии вкладки Global/Config.

## 8.6. Bus Sends surface
BSUR-001–008: 4 энкодера; банки 1–4/5–8/9–12/13–16; переназначение при смене банка; индикация банка; контекст selected channel; LED rings; View открывает Sends; для выходных шин доступны matrix sends.

## 8.7. Sends screen
Page 1: rotate 1–4 = level; press 1–4 = mute; encoder 6 rotate = сдвиг на 2, press = сдвиг на 4; 5 не описан.
Page 2: rotate 1 = tap первой пары, 3 = tap второй пары; 6 rotate/press = сдвиг 2/4. Остальные не описаны.
SND-001–008: измерители 16 sends, 4 редактируемых, шаг 2, шаг 4, независимый mute, попарный tap, общий state с SOF и surface, реальные измерители. Границы навигации уточняются.

## 8.8. Stereo Link (предварительная модель)
LINK-BUS-001–006: связывание двух шин, два аудиопотока, пространственное положение send, согласованное редактирование связанных параметров, отсутствие третьей шины, сохранение двух моношин при unlink. Допустимые пары, наследование, список параметров и Level/Pan требуют проверки.

## 8.9. Main LR
MAIN-001–008: assign, Stereo Bus button, mono pan, Pan/Bal по типу канала, master, EQ/Dynamics/Insert, 6 matrix sends, независимость Aux Sends от LR Assign.
Проектный equal-power pan: theta=pi*(p+1)/4, p=-1..1; gL=cos(theta), gR=sin(theta). Center -3.01 dB на сторону. Pan Law X32 не подтверждён. Balance регулирует существующие L/R без принудительного mono sum.

## 8.10. Mono/Center
MONO-001–007: независимый assign, Mono Bus button, Mono Level, DSP, физический output routing, matrix sends, поддержка LCR. Точный LCR law и настройки режима не установлены.

## 8.11. Main screen
Encoder 1 rotate Pan / press LR Assign; 2 rotate Mono Level / press Mono Assign; 5 press Solo; 6 rotate Fader / press Mute. Остальное не описано. Общий state с surface.

## 8.12. Matrix
MTX-001–010: 6 матриц; источники только Mix Bus 1–16 и Main LRC; независимые уровни посылов; 6 энкодеров Sends для выбранного bus; pre-fader matrix feed поддерживается с firmware 1.10; независимый master; 6-band EQ; Dynamics; Insert pre/post EQ; назначение физического выхода через Routing. Точные tap options, mute, stereo link и распределение Main L/R уточняются. Матрица не является физическим выходом. Matrix — конечная ступень внутреннего микширования: посылы Matrix → Mix Bus, Matrix → Main и Matrix → Matrix запрещены, Matrix не выбирается как источник входного канала. FEEDS при SELECT Matrix и соответствующий SOF редактируют только входящие посылы Bus/Main → Matrix; назначение Matrix на физические выходы разрешено.
Проектная модель m_k[n]=sum(b_j,t[n]*g_jk) с независимой обработкой после суммы.

## 8.13. Дополнение к главе 07: crossover
XOV-001–006: режимы BU (Butterworth), BS (Bessel), LR (Linkwitz-Riley); семейство крутизн 6/12/18/24 dB/oct (не утверждать все комбинации без проверки); high band low-pass, low band high-pass; при описанном high crossover band 5 исчезает; независимые частоты двух матриц; polarity invert матрицы. Стр. 34. Точные комбинации и поведение соседней low band требуют проверки. Дополнение расширяет FLT-001–006 главы 07, а не заменяет их.

## 8.14. Output delay
DLY-OUT-001–004: delay на физическом analog out; независимость задержек выходов; отображение ms/m/ft при 20 C; изменение encoder 6 Routing/Analog Out. Проектная формула delta_t_ms=1000*delta_d/343. Не путать с matrix DSP. Диапазон и шаг уточняются.

## 8.15. State / Audio graph
send: sourceId,destinationId,levelDb,muted,tap,subgroupAssigned,pan; bus: id,type,faderDb,muted,eq,dynamics,insert,mainAssign,monoAssign,pan,monoLevelDb,linkId; matrixSend: sourceId,destinationId,levelDb,tap. UI: sendBank,sendWindow,selectedChannelId. Один state для surface, screen, SOF. GainNode для sends/master, явные tap nodes, суммирование, channel splitter/merger, DelayNode на output. Предотвращать неконтролируемые циклы при bus-to-input routing: проектное ограничение, поведение оригинала уточняется. Не фиксировать неподтверждённые defaults.

## 8.16. Приёмка
AC-BUS-001: 16 mix, 6 matrix, независимые main.
AC-BUS-002: два когерентных равных сигнала суммируются +6.02 dB без clipping.
AC-BUS-003: pre-fader send неизменен при движении channel fader.
AC-BUS-004: post-fader send следует channel fader.
AC-BUS-005: send mute не изменяет остальные sends.
AC-BUS-006: subgroup unity и общий DSP после суммы.
AC-BUS-007: DCA не создаёт аудиошину.
AC-BUS-008: surface/screen/SOF синхронны.
AC-BUS-009: LR assign off не отключает aux.
AC-BUS-010: matrix суммирует Main и Mix Bus; прямой input send недоступен; исходящие Matrix → Bus/Main/Matrix отсутствуют в модели, UI и маршрутах. При SELECT Matrix все показанные посылы направлены в неё.
AC-BUS-011: pre-fader matrix feed независим от source master.
AC-BUS-012: crossover разделяет полосы на двух матрицах.
AC-BUS-013: output delay независим для двух физических выходов.
AC-BUS-014: stereo link сохраняет два потока.
AC-BUS-015: смена output routing сохраняет внутренний микс.

## 8.17. Ограничения
Не подтверждены точные шкалы, defaults, mute/DCA tap semantics, stereo link, LCR/pan law, matrix tap options, пресеты конфигурации, crossover combinations, задержки и циклы. Формулы, state, DSP architecture и acceptance criteria проектные. Глава 07 требует дополнения crossover по стр. 34. Интерактивные схемы чата не входят в Markdown; оригинальная консоль не измерялась.
