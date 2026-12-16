# 09. FX Rack
Sources: manual pp. 11,21–27,30,59. Preliminary specification; exact firmware behavior and ranges require verification.

## 9.1 Rack
FXR-001–012: eight independent two-channel processors; FX1–4 send/return or insert; FX5–8 insert; independent algorithm and parameters per slot; FX1–4 return L/R; simultaneous operation within valid configurations; combined algorithm occupies one slot; source and algorithm separate; DSP persists across UI navigation; slot-specific algorithm availability.

## 9.2 Routing
FX-SND-001–012: Mix Bus source; independent L/R source; same source mono-in stereo-out; distinct sources two-channel input; FX1–4 corresponding returns; separate return faders; Main LR assign; Mix Bus sends; send does not alter dry level; return controls wet level; Aux/USB/FX bank; safe feedback handling (design).
FX-INS-001–011: slots 1–8 insert; select insert source; assign via Config; serial processing; channel insert position; exclusive ownership per dual side; warning on conflict; independent dual sides; stereo processing; disconnect restores path; connection and parameters separate.

## 9.3 Modes
FX-MODE-001–006: stereo shared parameters; dual independent A/B; no cross-edit; M/S where supported; detector link algorithm-specific; distinct catalog IDs. Proposed M=(L+R)/sqrt(2), S=(L-R)/sqrt(2), inverse same transform.

## 9.4 UI
FX-UI-001–010: Effects opens FX; eight slots; focus; algorithm; routing; I/O meters; pending source; pending algorithm; side mute; encoder6 slot.
Home encoders: 1/2 rotate source L/R, press confirm; 4 press side mute; 5 rotate algorithm, press assign (manual also describes side mute: unresolved); 6 rotate slot, press editor; 3 unspecified.
FX-ED-001–009: editor per slot; algorithm-specific appearance; virtual equipment representation; six encoders; layer navigation; DSP updates; persist on navigation; encoder6 press return Home per manual; common parameter state.

## 9.5 Catalog (FXA IDs, manual p59)
001 Hall Reverb; 002 Ambience; 003 Rich Plate Reverb; 004 Room Reverb; 005 Chamber Reverb; 006 Plate Reverb; 007 Vintage Reverb; 008 Vintage Room; 009 Gated Reverb; 010 Reverse Reverb; 011 Stereo Delay; 012 3-Tap Delay; 013 Rhythm Delay; 014 Stereo Chorus; 015 Stereo Flanger; 016 Stereo Phaser; 017 Dimension-C; 018 Mood Filter; 019 Rotary Speaker; 020 Tremolo/Panner; 021 Suboctaver; 022 Delay + Chamber; 023 Chorus + Chamber; 024 Flanger + Chamber; 025 Delay + Chorus; 026 Modulation Delay; 027 Dual Graphic EQ; 028 Stereo Graphic EQ; 029 Dual TruEQ; 030 Stereo TruEQ; 031 Dual DeEsser; 032 Stereo DeEsser; 033 Stereo Xtec EQ1; 034 Dual Xtec EQ1; 035 Stereo Xtec EQ5; 036 Dual Xtec EQ5; 037 Wave Designer; 038 Precision Limiter; 039 Combinator; 040 Dual Combinator; 041 Fair Comp; 042 M/S Fair Comp; 043 Dual Fair Comp; 044 Leisure Comp; 045 Dual Leisure Comp; 046 Ultimo Comp; 047 Dual Ultimo Comp; 048 Dual Enhancer; 049 Stereo Enhancer; 050 Dual Exciter; 051 Stereo Exciter; 052 Stereo Imager; 053 Edison EX1; 054 Sound Maxer; 055 Dual Guitar Amp; 056 Stereo Guitar Amp; 057 Dual Tube Stage; 058 Stereo Tube Stage; 059 Dual Pitch Shifter; 060 Stereo Pitch. 061 Delay + Flanger described p26 but absent p59 list; availability unconfirmed.

## 9.6 Reverb
REV-P01–13: Pre Delay, Decay, Size, Damp, Diffusion, Level, Low Cut, High Cut, Bass Mult, Spread, Shape, Mod Speed, Tail Gain. Algorithm-specific subsets.
Hall: Size/Diffusion/Shape; Ambience: virtual space; Rich Plate/Room: Echo Delay/Feedback L/R; Chamber: Reflection Delay/Gain L/R; Plate: Bass Mult/Xover/Mod Depth/Speed; Vintage Room: ER Delay L/R, ER Level, Rev Delay, Hi/Low Multiply, Time, Room Size, Density, High/Low Cut; Vintage Reverb: time, LF/HF multiply, modulation, predelay, cuts, level, front/rear, vintage; Gated: predelay, decay, attack, density, spread, low cut, hi shelf freq/gain, diffusion; Reverse: predelay, decay, rise, diffusion, spread, low cut, hi shelf freq/gain.
REV-001–010: early/late reflections, predelay, decay, frequency-dependent damping, stereo, modulation, gated envelope, rising reverse envelope, smooth changes, distinct algorithms. Proposed hybrid convolution/FDN/worklet.

## 9.7 Delay
DLY-FX-001–006: stereo independent times; master time up to 3s (Stereo Delay); rhythmic factors; feedback modes ST/X/M; input and feedback filters; multi-tap gain and timing.
011: Mix, Time, Lo/Hi Cut, Factor L/R, Offset LR, Feed Lo/Hi Cut, Feed L/R, Mode.
012: Time Base, Gain Base, Pan Base, Lo/Hi Cut, X-Feed, Mono, Feed, Factor/Gain/Pan A/B.
013: Time Base, Gain Base, Spread, Feedback, Lo/Hi Cut, Factor/Gain A/B/C, Mono, X-Feed.
Proposed t_i=T*f_i; feedback matrix with bounded stability; DelayNode or worklet.

## 9.8 Modulation
MOD-001–005: LFO rate/depth, waveform, stereo phase, envelope modulation where supported, continuous parameter changes.
014 Chorus: Delay L/R, Width, Speed, Mix, Lo/Hi Cut, Phase, Spread, Wave.
015 Flanger: chorus controls plus signed Feedback, Feed HC/LC.
016 Phaser: Stages, Mix, Speed, Depth, Base, Reso, Wave, Phase, Env Mod, Attack/Hold/Release.
017 Dimension-C: four combinable mode buttons, mono/stereo, bypass.
018 Mood Filter: Env Mod, Attack/Release, Wave (7), Phase, Speed, Depth, Reso, Base 20Hz–15kHz, LP/HP/BP/Notch, Mix, 2/4 pole, Drive, Sidechain B controls A; left processed to both outputs.
019 Rotary: Lo/Hi Speed, Fast, Accel, Stop, Distance.
020 Tremolo/Panner: Speed, Depth, Phase, Wave, Attack/Hold/Release, Env Speed/Depth.
021 Suboctaver: catalog only; parameters unresolved.

## 9.9 Combined
COM-FX-001–003: one slot; component balance and mix; serial/parallel or crossfeed only where documented.
022 Delay+Chamber: Balance, Lo Cut, Mix, Time, Pattern, Feedback, Feed HC, Xfeed, Predelay, Decay, Size, Damping.
023 Chorus+Chamber: Balance, Lo Cut, Mix, Speed, Delay, Depth, Phase, Wave, Predelay, Decay, Size, Damping.
024 Flanger+Chamber: as 023 except Wave not documented, signed Feed.
025 Delay+Chorus: Time, Pattern, Feed HC, Feedback, Xfeed, Balance, Speed, Delay, Depth, Phase, Wave, Mix.
026 Modulation Delay: Balance, serial/parallel, Time, Feed, Lo/Hi Cut, Depth, Rate, reverb type ambience/club/hall, Decay, Hi Damp.
061 Delay+Flanger: as 025 with signed Feed instead of Wave; availability unresolved.

## 9.10 EQ
GEQ-001–006: 31 bands 20Hz–20kHz, +/-15dB, master level, independent dual/shared stereo, TruEQ overlap compensation, GEQ on Faders.
GEQ-007–010: encoder1 press enters GEQ on Faders; eight right faders per bank; LCD shows band; exit restores normal assignment (design invariant). Exact bank navigation unresolved.
033/034 Xtec EQ1: Gain, engage, Lo Freq/Boost/Att, high-frequency equivalents per manual; exact labels verify.
035/036 Xtec EQ5: three center frequencies, low/high boost, mid cut.
Proposed biquad cascade; TruEQ fit target curve rather than identical uncorrected cascade.

## 9.11 Dynamics
FDYN-001–005: independent effect dynamics vs channel DSP; actual gain reduction; attack/release response; linked/dual/M/S where applicable; output gain.
031/032 DeEsser: catalog only, exact controls unresolved.
037 Wave Designer: Attack, Sustain, Gain.
038 Precision Limiter: AutoGain, Stereo Link, Input Gain up to +18dB, Output Gain, Squeeze, Attack 0.05–1ms, Release 0.05ms–1.04s as printed (verify), Knee 0–10dB.
039/040 Combinator: Mix, Attack, Release, Auto Release, Xover, Ratio, Threshold, Gain, SBC, Speed, meter mode, per-band Threshold/Gain.
041–043 Fair: Bias, Balance, six timing positions, Input Gain, Threshold; stereo/M/S/dual.
044/045 Leisure: Gain, Peak Reduction, Output Gain, Comp/Limit.
046/047 Ultimo: Input, Output, Attack, Release, Ratio.
Worklet detector and gain envelope; model-specific nonlinearities approximate until measured.

## 9.12 Enhancement
048/049 Enhancer: Bass/Mid/Hi Gain, Bass/Hi Freq, Mid Q, Out Gain, Stereo Spread, Solo Mode.
050/051 Exciter: Tune, Peak, Zero Fill, Timbre, Harmonics, Mix, Solo Mode.
052 Imager: Balance, Mono Pan, Stereo Pan, Out Gain, shelving Freq/Q/Gain.
053 Edison EX1, 054 Sound Maxer: catalog only; exact controls unresolved.
ENH-001–003: harmonic processing distinct from linear EQ; effect solo isolates contribution where available; stereo processing preserves independent signal components.

## 9.13 Amp/Tube/Pitch
055/056 Guitar Amp: Preamp, Buzz, Punch, Crunch, Drive, Low, High, Level, Cabinet bypass.
057/058 Tube: Drive, Even, Odd, Gain, Lo/Hi Cut, Bass Gain/Freq, Treble Gain/Freq.
059/060 Pitch: Mix, Semi (up to +/- octave), Cent, Delay, Lo/Hi Cut; dual Gain/Pan.
ATP-001–004: nonlinear harmonic generation, cabinet bypass, pitch change without changing playback duration (design), independent dual parameters. Worklet oversampling and pitch processing proposed.

## 9.14 State and DSP
FX-STATE-001–005: slotId, algorithmId, sourceL/R, muteL/R, paramsShared/A/B, insertBindings; separate UI pending selection/focus/layer; catalog metadata per parameter (id,label,unit,min,max,step,default,curve,layer,encoder,verification); single source of truth; scene serialization subject to recall rules. Unknown metadata stays unresolved, not fabricated.
FX-DSP-001–005: persistent graph; smoothed parameters; safe feedback; real meters; no silent pass-through masquerading as implemented algorithm. Exact algorithm emulation not claimed; distinguish UI-only, functional DSP, measured fidelity.

## 9.15 Acceptance
AC-FX-001 eight slots and valid modes; 002 mono-in stereo-out; 003 independent sends; 004 return level changes wet only; 005 serial insert; 006 occupied insert warning; 007 independent dual sides; 008 pending source not committed; 009 parameter persistence; 010 delay impulse timing; 011 reverb decay; 012 modulation changes response; 013 GEQ faders and restore; 014 limiter response; 015 pitch ratio; 016 real meters; 017 scene roundtrip; 018 safe feedback; 019 all catalog entries registered and unsupported controls explicitly marked; 020 slot restrictions.

## 9.16 Open questions
Firmware, slot/algorithm compatibility, parameter ranges/defaults/steps, exact editor layers, FX5 encoder ambiguity, bypass/tail semantics, stereo insert ownership, GEQ bank navigation, TruEQ compensation, proprietary DSP, undocumented Suboctaver/DeEsser/Edison/Sound Maxer, Delay+Flanger discrepancy. No hardware measurements. Compact Markdown excludes chat illustrations and interactive demos.
