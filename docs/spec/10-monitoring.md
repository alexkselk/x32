# 10. Monitoring / Solo / Talkback
Sources: X32 Preliminary User Manual pp.15,31,60–62, sections 2.3,5.7,7.10.1–3. Requirements below follow manual; implementation proposals and unresolved details are identified.

## 10.1 Architecture
MON-001–010 respectively: independent control room path; stereo; Solo bus; default monitor source when no solo; solo overrides source; audience mix unchanged; stage mixes unchanged; independent monitor/phones levels; digital gain precedes analog level; bank navigation preserves solo.
Functional graph: sources -> solo priority or default source/trim -> monitor gain -> delay/mono/dim -> monitor and phones levels. Exact processing order and taps unresolved.

## 10.2 Surface
MON-HW-001–007: Monitor Level, Phones Level, Mono, Dim, View, Clear Solo (above master faders), Main/Solo meters. Hardware and screen synchronized.

## 10.3 Screen
Tabs Monitor, Talkback A, Talkback B, Oscillator.
Monitor encoders rotate/press: 1 gain/unspecified; 2 solo option/apply; 3 delay/toggle; 4 dim level/toggle; 5 source trim/mono; 6 source/commit.
MON-UI-001–006: four tabs; contextual encoders; gain in dB; multisegment meter; source commit encoder6; no Utility functions.

## 10.4 Source
MSRC-001–007: Off, LR Bus, LR+C/M, LR PFL, LR AFL, Aux returns 5/6, Aux returns 7/8.
MSRC-008–012: preserve default source during solo; restore after clear; trim -20 to +20 dB; trim does not alter source; Off does not disable solo. Exact LR vs AFL tap and trim storage unresolved.

## 10.5 Solo
SOLO-001–008: independent solo bus; PFL; AFL; PFL independent of fader; AFL reflects fader/pan; not solo-in-place; multiple solo; global clear.
SPR-001–006: input > DCA > bus > main LRC/mono; independent of bank; separate requested/effective solo sets; recompute after higher priority removed. Last two are proposed behavior pending verification. Matrix priority unresolved.

## 10.6 Options
SOPT-001–007: Exclusive (Last), Solo Follows Select, Select Follows Solo, Channel Solo AFL, Mix Bus AFL/PFL, DCA Group AFL, Use Master Fader.
EXS-001–004: new solo clears previous; simultaneous presses allow multiple; nonexclusive sequential multiple; clear all.
SFS-001–004: disabled select does not alter solo; enabled follows selection when solo active; requires initial solo per p31 (p60 omits condition); sync indicators.
FSS-001–004: solo selects channel; strip updates; disabled preserves selection; prevent recursive events (design).
UMF-001–007: normal main fader controls LR; override controls solo/monitor; main mute controls monitor mute; preserve main level; no main level mutation; restore assignment; virtual motor fader reflects current target.

## 10.7 Monitor DSP
MDSP-001–010: digital gain; independent monitor/phones; dim -40..0dB; preserve dim setting; mono; delay independent of output delay; delay toggle; ms/m/ft display; preserve delay setting; source mixes unchanged.
Proposed gain=10^(dB/20), mono=(L+R)/2, distance=343*timeSeconds. Mono normalization and speed assumption not measured. Exact delay limits and phones dim behavior unresolved.

## 10.8–10.9 Talkback architecture and surface
Two paths A/B; internal or external mic; initial talk level, automatic compression, path gain/enable, routing. Exact shared stages unresolved.
TB-HW-001–006: internal mic; virtual external XLR; Talk Level; Talk A; Talk B; View. Browser mic with permission or training sample (design).

## 10.10 Talkback tabs
Encoders rotate/press: 1 unspecified/enable; 2 unspecified/internal-external; 3 gain/auto dim; 4 destination/toggle; 5 unspecified/latch; 6 lamp brightness/on-off. Input and gain reduction meters.
TBR-001–009: independent A/B destination sets; multiple destinations; encoder4 selects/toggles; A edits preserve B; only assigned destinations; deactivate stops signal; gain does not alter channel sends. 18 destinations: buses 1–16, Main LR, Center/Mono. No matrix listed.

## 10.11 Activation
TBA-001–007: latch; nonlatch; toggle on repeated press; hold to talk; release stops; browser focus loss clears momentary talk (design); synchronized indicators. Handle pointerdown/up/cancel and focus loss.

## 10.12 DSP
TBD-001–006: initial Talk Level; additional gain; automatic compression; real input meter; real gain reduction meter; independent channel dynamics. Compressor parameters not documented.
ADIM-001–006: configurable auto dim; active talkback dims control room; release restores; main/stage unaffected; preserve manual dim; overlapping causes do not prematurely restore. Proposed effectiveDim = manualDim OR (A.active AND A.autoDim) OR (B.active AND B.autoDim). Depth, phones and simultaneous A/B behavior unresolved.

## 10.13 Lamp
LAMP-001–004: encoder6 brightness; press toggle; shared physical lamp state; no audio effect. 12V 5W. Proposed visual surface illumination.

## 10.14 Oscillator
Sine, pink, white noise. Encoders rotate/press: 1 level/on-off; 2 primary frequency/unspecified; 3 alternate frequency/switch; 4 type/commit; 5 unspecified; 6 destination/commit. Meter.
OSC-001–015: sine; pink; white; level; on-off; primary frequency; alternate frequency; switch; type commit; 26 destination choices; destination commit; real meter; off stops signal; no ordinary input channel consumed; disabled at new training session (design).
Destinations: Mix Bus 1–16, Main L, R, L+R, Center/Mono, Matrix 1–6.
DSP proposal: OscillatorNode, AudioWorklet noise (white flat PSD, pink 1/f), GainNode, dynamic routing, real meter, short gain ramps.

## 10.15 State
monitorState: source, sourceTrimDb, digitalGainDb, monitorLevel, phonesLevel, mono, dim{manualEnabled,attenuationDb}, delay{enabled,timeMs}, masterFaderOverride, monitorMute.
soloState: activeChannelIds, options{exclusive,soloFollowsSelect,selectFollowsSolo,channelSoloAfl,mixBusListenMode,dcaGroupAfl,useMasterFader}.
talkbackState: talkLevel, paths A/B{active,micSource,gainDb,autoDim,latchMode,destinations}, lamp{enabled,brightness}. Mic/latch scope preliminary.
oscillatorState: enabled,type,levelDb,primaryFrequencyHz,alternateFrequencyHz,activeFrequency,destination.
Derived: effectiveSoloSources, effectiveMonitorSource, effectiveMonitorDim, effectiveMasterFaderTarget, effectiveTalkbackDestinations, effectiveOscillatorFrequency. Unknown defaults/ranges remain null; initial false values proposed, not factory defaults.

## 10.16 Events
SOLO_TOGGLE, SOLO_CLEAR, CHANNEL_SELECT, SOLO_OPTION_CHANGE, MONITOR_SOURCE_COMMIT, MONITOR_MONO_TOGGLE, MONITOR_DIM_TOGGLE, MONITOR_DELAY_CHANGE, MASTER_FADER_OVERRIDE, TALKBACK_PRESS, TALKBACK_RELEASE, TALKBACK_DEST_TOGGLE, TALKBACK_AUTO_DIM_CHANGE, OSCILLATOR_ENABLE, OSCILLATOR_TYPE_COMMIT, OSCILLATOR_DEST_COMMIT, OSCILLATOR_FREQ_SWITCH, LAMP_TOGGLE. Proposed identifiers.

## 10.17 Acceptance
AC-MON-001–032 respectively: default source; solo override; main unaffected; stage unaffected; PFL fader independence; AFL fader response; input>DCA; DCA>bus; bus>main; global clear; exclusive; solo follows select; select follows solo; master override preserves LR; -20dB dim amplitude 0.1; mono equal outputs; delay time; independent phones; independent A/B routing; multiple destinations; momentary hold; latch toggle; auto dim; preserve manual dim; sine frequency; pink spectrum; white spectrum; alternate frequency preserves values; oscillator destination; oscillator off; focus loss clears momentary talk; hardware/screen synchronization.

## 10.18 Training
TR-MON-001–012: PFL with lowered fader; AFL level/pan; multiple solo; hidden solo clear; mono compatibility; FOH delay alignment; talk to drummer only; two talkback groups; output test tone; pink noise Main LR; matrix signal test; monitor console master override.

## 10.19 Open questions
Matrix/Aux/FX priority; suppressed solo retention; simultaneous press timing; combined follow options; exact PFL DSP/mute tap; overlapping DCA membership; gain range/step/default; delay max/step; LR vs LR AFL; per-source trim; mono normalization; phones dim; shared A/B settings; compressor characteristics; talkback injection points; auto dim depth/interaction; oscillator frequency/level ranges and multiple destinations; lamp range/default; scene recall scope. No hardware verification. Compact Markdown omits interactive illustrations; diagrams in chat are conceptual, not exact panel replicas.
