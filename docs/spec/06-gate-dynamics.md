# Глава 06. Gate и Dynamics
Источник: Behringer-X32_Manual.pdf, стр. 13, 46–48, разделы 7.2.3–7.2.4.

## 6.1. Архитектура
DSP-DYN-001–008: независимые Gate и Dynamics, отдельные enabled и детекторы, внешний key, вычисление усиления по уровню key, временная обработка, сохранение настроек при bypass, реальные измерители DSP. Проектная архитектура: audio input → gain control → output; key source → key filter → detector → gain computer → envelope → gain control.

## 6.2. Channel Strip
DCS-001–008: Gate/Ducker on/off, Gate Threshold, Gate View, Comp/Exp on/off, Dynamics Threshold, Dynamics View, LED rings, processing indicators соответственно. Контекст выбранного канала; включение не меняет режим.

## 6.3. Gate
GAT-001–005: Gate, Ducker, три режима Expander; точные коэффициенты не установлены.
GAT-006–012: Threshold dB, Range dB, Attack ms, Hold ms, Release ms, Enabled, Mode.

## 6.4. Статические модели (проектные)
K — уровень key, X — основной сигнал, T — порог, R — положительная величина максимального ослабления, A — ослабление.
Gate: A_target = K<T ? R : 0.
Ducker: A_target = K>=T ? R : 0.
Expander: A_target = min(R,max(0,(T-K)*(ratio-1))).
Y=X-A; g=10^(-A/20). Временная обработка применяется к A. Формулы не являются раскрытыми алгоритмами Behringer.

## 6.5. Gate timing
GTM-001–006: открытие с Attack, запуск Hold при падении ниже порога, удержание открытого состояния, закрытие с Release, отмена закрытия при повторном превышении, ограничение Range. Проектный автомат CLOSED/OPENING/OPEN/HOLDING/CLOSING. Формулировка Release в руководстве неоднозначна; точные переходы и гистерезис требуют проверки.

## 6.6. Gate screen
| Encoder | Page 1 rotate | Page 1 press | Page 2 rotate | Page 2 press |
|---|---|---|---|---|
|1|Threshold|On/Off|Threshold|On/Off|
|2|Mode|Не описано|Mode|Не описано|
|3|Attack|Не описано|Не описано|Не описано|
|4|Hold|Не описано|Key Frequency|Filter On/Off|
|5|Release|Не описано|Key Filter Slope|Key Solo|
|6|Range|Не описано|Key Source|Confirm|
Источник: стр. 47.

## 6.7. Dynamics
CMP-001–014: Enabled, Compressor/Expander, Threshold, Ratio, Attack, Hold, Release, Peak/RMS, Linear/Log, Auto, Makeup Gain, Mix, Knee, Pre/Post EQ соответственно.

## 6.8. Compressor
Проектная hard-knee модель A_target=max(0,(K-T)*(1-1/ratio)); Y=X-A+Makeup. При Self, X>T, Y=T+(X-T)/ratio без Makeup. При 4:1 превышение 12 dB даёт 3 dB, GR=9 dB.

## 6.9. Knee
KNE-001: пять дискретных настроек. KNE-002: hard knee резкий переход. KNE-003: soft knee плавный переход. Проектная интерполяция: при d=K-T и ширине W, A=0 ниже -W/2; A=(1-1/r)*(d+W/2)^2/(2W) внутри; A=(1-1/r)*d выше. Соответствие пяти настроек ширине не установлено.

## 6.10. Detector
DET-001 Peak, DET-002 RMS, DET-003 переключение нажатием 3 Page 1. Проектные модели abs(x) и sqrt(mean(x^2)); окно и усреднение уточняются.

## 6.11. Envelope
ENV-001 Linear — постоянная скорость изменения; ENV-002 Log — экспоненциальное приближение; ENV-003 переключение нажатием 4 Page 1. Проектные формулы A_next=A+clamp(target-A,-s,s); A_next=A+alpha*(target-A), alpha=1-exp(-dt/tau). Калибровка времени открыта.

## 6.12. Timing и Auto
CTM-001–006: Attack нарастание ослабления, Hold задерживает восстановление, Release восстановление, Auto нажатием 5 Page 1, автоматическая оптимизация Attack/Hold/Release, отдельное хранение ручных и эффективных параметров (проектное решение). Алгоритм Auto неизвестен.

## 6.13. Mix и Makeup
MIX-001: Mix регулирует долю обработанного сигнала. MIX-002: 100% wet, 0% dry (проектная интерпретация). MIX-003: Makeup Gain компенсирует ослабление. Проектная модель y=(1-m)*x+m*x*10^((M-A)/20), m от 0 до 1. Положение Makeup относительно Mix требует проверки. Bypass возвращает необработанный сигнал.

## 6.14. Key / Sidechain
KEY-001: независимый Key Source для Gate и Dynamics. KEY-002: Self и другие доступные входы/выходы. KEY-003: выбор энкодером 6 Page 2, нажатие подтверждает. KEY-004: фильтр частоты энкодером 4, нажатие on/off. KEY-005: slope энкодером 5. KEY-006: нажатие 5 отправляет key в Solo. KEY-007: фильтрация key не эквализирует основной тракт (проектный инвариант). Точный перечень источников, типов фильтра и точка Key Solo уточняются.

## 6.15. Dynamics screen
|Encoder|Page 1 rotate|Page 1 press|Page 2 rotate|Page 2 press|
|---|---|---|---|---|
|1|Threshold|On/Off|Threshold|On/Off|
|2|Ratio|Comp/Exp|Mix|Не описано|
|3|Attack|Peak/RMS|Knee|Pre/Post EQ|
|4|Hold|Linear/Log|Key Frequency|Filter On/Off|
|5|Release|Auto|Key Slope|Key Solo|
|6|Makeup|Не описано|Key Source|Confirm|
Источник: стр. 48. Home Page 1 энкодер 2 управляет Gate Threshold/On-Off; 4 вращение — Dynamics Pre/Post EQ; 5 — Dynamics Threshold/On-Off.

## 6.16. DSP и состояние (проектные)
gate: enabled,mode,thresholdDb,rangeDb,attackMs,holdMs,releaseMs,key.
dynamics: enabled,mode,thresholdDb,ratio,attackMs,holdMs,releaseMs,detector,envelope,auto,makeupDb,mix,knee,position,key.
key: sourceId,filterEnabled,frequencyHz,slopeId. Pending key и key solo — UI/monitoring. Envelope, detector history, hold timer и GR — runtime, отдельно от сохраняемых параметров. Использовать AudioWorklet для расширенной обработки; DynamicsCompressorNode не покрывает все функции. Сглаживать изменения и сохранять состояние при переключении UI. Не фиксировать неподтверждённые заводские значения.

## 6.17. Приёмка
AC-DYN-001: Gate ниже порога достигает Range после перехода, выше открывается.
AC-DYN-002: Ducker ослабляет основной сигнал при превышении порога внешним key.
AC-DYN-003: Expander увеличивает ослабление ниже порога.
AC-DYN-004: Hold предотвращает преждевременное закрытие/восстановление.
AC-DYN-005: hard knee 4:1, T=-24, X=-12, Makeup=0 даёт -21 dBFS после установления.
AC-DYN-006: Mix 0% dry, 100% wet.
AC-DYN-007: Key Filter меняет детектирование, не АЧХ основного тракта при фиксированном усилении.
AC-DYN-008: Key Source не меняется до подтверждения.
AC-DYN-009: Pre/Post EQ меняет порядок обработки.
AC-DYN-010: bypass сохраняет настройки, UI синхронизирован.
AC-DYN-011: измерители соответствуют фактическому DSP.
AC-DYN-012: Peak/RMS и Linear/Log дают различимые характеристики на тестовых сигналах.

## 6.18. Ограничения
Диапазоны, шаги, заводские значения, доступность по типам каналов, коэффициенты экспандеров, алгоритм Dynamics Expander, knee, RMS, Auto, временная калибровка, гистерезис, фильтры, точки отбора и порядок Makeup/Mix требуют сверки. Математика и критерии — проектные решения, не измеренные алгоритмы X32. Интерактивные графики чата не входят в Markdown.
