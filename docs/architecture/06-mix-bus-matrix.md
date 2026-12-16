# Этап 06 — Mix Bus / Main C / Matrix
Основано на [главе 08 ТЗ](../spec/08-mix-bus-main-matrix.md). Релиз 06. Цель: смешивать мониторные и выходные шины непосредственно на рабочей поверхности, не используя форму отладочных команд.

## Органы управления
- Вкладка SENDS (SELECT). Вход/Aux/FX: 16 Mix Bus sends, четыре банка по четыре; Bus/Main LR/Main C: шесть Matrix sends. SELECT Matrix: вкладка FEEDS, только входящие шины (18 источников, три окна по шесть), редактирование тех же параметров Bus/Main → Matrix. Каждый слот — уровень от −∞ до +10 dB, tap, MUTE и реальный post-send peak meter. Двойной щелчок по уровню возвращает unity. Метры — фактические AnalyserNode после send gain/mute, до суммы, включая активные и нулевые посылы контекста.
- SUB — отдельное проектное назначение входного посыла в подгруппу, unity post-fader, прежние level/tap сохраняются и восстанавливаются при выключении SUB; MUTE независим, прямой LR Assign не выключается автоматически. Это per-send реализация; глобальный bus subgroup preset ещё не добавлен.
- Вкладка MAIN: LR Assign, независимый Main C/M Assign и Mono Level; Matrix Ø на матричном канале. Main C и Matrix имеют собственные master/Mute, 6-полосный EQ и физические назначения через Routing I/O.
- SOF: входы ↔ Bus как раньше; SELECT Bus/Main + правый банк Matrix/Main C → шесть Matrix sends; SELECT Matrix + левый Bus masters → 16 входящих Bus sends. Главный Main LR всегда остаётся мастер-фейдером; Main C в правом банке остаётся своим мастер-фейдером. SUB показывает unity, фейдер посыла блокируется. Выход из SOF возвращает прежние master/channel значения.
- Селектор «Слушать» рядом с транспортом: Main LR, любой Bus, Matrix, Main C или физический mono output. Mono прослушивается одинаково в двух каналах браузера. Это виртуальный монитор, не автоматическая физическая коммутация и не Solo/PFL/AFL. Смена цели может кратко пересоздавать граф, сохраняя фазу демо.

## Модель
Схема v4. Инвентарь 876 посылов: 48×16 Mix Bus = 768, (16 Bus + Main LR + Main C)×6 Matrix = 108. Нет sends вход → Matrix, Matrix → Mix Bus, Matrix → Main или Matrix → Matrix. Матрицы терминальные; допускается назначение на физические выходы и прослушивание. Выбор Matrix не создаёт исходящих посылов: FEEDS и SOF редактируют только входящие Bus/Main → Matrix. Команды на обратный посыл и выбор Matrix в качестве источника входного канала отклоняются. Все новые Matrix sends отключены уровнем −∞, tap post-fader. Идентификатор send:sourceId>destinationId, тип matrixSend, общие send.levelDb/send.muted, отдельный enum matrixSend.tap (pre-fader/post-fader).
У source/Aux/FX/Bus есть channel.monoAssign=false и channel.monoLevelDb=0; у Matrix channel.matrixPolarityInverted=false. У Mix Bus sends send.subgroupAssigned=false. Снимки v1/v2/v3 автоматически мигрируют к v4, сохраняя исходные маршруты и уровни; v4 со структурными ошибками отклоняется. Все действия по-прежнему через Command Engine, старый жест не изменяет новый target. Включение subgroup с циклом отклоняется.

## DSP
- Матрица суммирует только Mix Bus и Main. Pre-fader берёт сигнал после EQ/до мастера и учитывает mute по существующему учебному профилю; post-fader берёт реальный выход источника. Main LR → mono matrix = 0.5 L + 0.5 R до send gain. Это документированный проектный fold-down (когерентные L=R сохраняют unity), не подтверждённая X32 pan law. Сумма не нормализуется.
- Main C получает post-fader сигналы разрешённых каналов через отдельный Mono Level, даже если LR Assign off. Main C имеет независимый master и mute, может подаваться в Matrix. LCR panning не реализовано.
- Матричный polarity — signed gain после суммы, перед 6-band EQ; Matrix master/Mute после EQ. Физические tap и output delay уже реализованы на этапе 04. Обычная регулировка уровня существующего посыла меняет gain, добавление/удаление ребра или переключение tap может пересоздать граф. Посылы, обслуживаемые текущими метерами, имеют отдельные суммирующие узлы; нулевой неактивный посыл не резервирует ребро в матрицу/Bus.
- Выходной sample ceiling и ограничение прослушивания остаются прежними.

## Проверка
BUS-001–004: допустимые источники, отсутствие Matrix → Bus и обратного назначения Matrix на вход, разные taps, суммирование Main LR, независимый Main C, обратимые SOF bindings, subgroup unity и сохранение level, отклонение цикла, миграция и безопасные meter nodes. В прежний offline runner добавлены 4 сценария на двух sample rates (8 PCM), доступные по кнопке диагностики по необходимости. Не требуется массово повторять весь браузерный suite при каждом этапе.

## Открытые пункты
Stereo Link и Pan/Bal связанных bus/matrix, глобальные bus presets, точный pair tap, LCR law, crossover BU/BS/LR, динамика/insert выходных шин, Solo/Monitor, DCA gain, FX и полноценная training логика ещё не закончены. Оригинальные диапазоны, tap/mute law и физическое расположение органов не сверены с оборудованием.
