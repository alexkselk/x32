import { pad } from '../../core/registry/entities.js';

export const SOURCE_MODES = Object.freeze(['sine','white','pink','demo','jazz']);
export const DEMO_BPM=112;
export const DEMO_BEATS=16;
// Original, synthetic instrumental teaching stems (not recordings of a band).
const stems=[
  ['Kick',0,0],['Snare',-1,0],['Hi-hat',-6,-.35],['Open hat',-8,.45],
  ['Clap',-8,.12],['Shaker',-9,.6],['Tom',-5,-.3],['Ride',-10,-.6],
  ['Bass',-1,0],['Keys chords',-6,-.45],['Keys accents',-8,.5],
  ['Pluck L',-8,-.65],['Pluck R',-8,.65],['Pad',-10,0],['Lead',-5,.12],['Percussion',-7,-.2],
];
export const DEMO_TRACKS=Object.freeze(stems.map(([label,levelDb,pan],i)=>Object.freeze({
  channelId:'in:'+pad(i+1),port:'port:local-in:'+pad(i+1),label,levelDb,pan,
})));
export const sourcePortsFor=(mode,testPort,multitrackCount=0)=>{
  if(mode==='demo')return DEMO_TRACKS.map(t=>t.port);
  if(mode==='jazz'){
    if(!Number.isInteger(multitrackCount)||multitrackCount<1||multitrackCount>32)throw new Error('Load the multitrack first');
    return Array.from({length:multitrackCount},(_,i)=>'port:local-in:'+pad(i+1));
  }
  return [testPort];
};
const TAU=2*Math.PI;
const hz=midi=>440*2**((midi-69)/12);
const rng=seed=>()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/2147483648-1;};
const fade=(data,rate,seconds=.006)=>{
  const n=Math.min(Math.floor(data.length/2),Math.floor(rate*seconds));
  for(let i=0;i<n;i++){const f=i/n;data[i]*=f;data[data.length-1-i]*=f;}
};
function normalize(data,peak){
  let max=0;for(const x of data)max=Math.max(max,Math.abs(x));
  if(max>0){const gain=peak/max;for(let i=0;i<data.length;i++)data[i]*=gain;}
}
function checkRate(rate){if(!Number.isInteger(rate)||rate<8000||rate>192000)throw new RangeError('Unsupported sample rate');}
export function generateNoise(mode,rate,seconds=4){
  checkRate(rate);if(!['white','pink'].includes(mode)||!Number.isFinite(seconds)||seconds<=0||seconds>8)throw new RangeError('Invalid noise options');
  const data=new Float32Array(Math.round(rate*seconds)),random=rng(0x82bb341);
  let b0=0,b1=0,b2=0,b3=0,b4=0,b5=0,b6=0;
  // Paul Kellet-style pink spectrum approximation. Warp pole coefficients for rate.
  const poles=[.99886,.99332,.969,.8665,.55,-.7616].map(x=>Math.sign(x)*Math.abs(x)**(44100/rate));
  for(let i=0;i<data.length;i++){
    const w=random();
    if(mode==='white')data[i]=w;
    else {
      b0=poles[0]*b0+w*.0555179;b1=poles[1]*b1+w*.0750759;b2=poles[2]*b2+w*.153852;
      b3=poles[3]*b3+w*.3104856;b4=poles[4]*b4+w*.5329522;b5=poles[5]*b5-w*.016898;
      data[i]=b0+b1+b2+b3+b4+b5+b6+w*.5362;b6=w*.115926;
    }
  }
  fade(data,rate);normalize(data,.25);return data;
}

// Produce a deterministic four-bar loop at the AudioContext's rate.
// Each stem has its own mono PCM buffer and common timeline. No external files.
export function generateDemoStems(rate){
  checkRate(rate);
  const beat=60/DEMO_BPM,length=Math.round(DEMO_BEATS*beat*rate);
  const tracks=DEMO_TRACKS.map(()=>new Float32Array(length));
  function event(track,when,duration,voice,amp=1){
    const data=tracks[track],start=Math.round(when*beat*rate),end=Math.min(length,start+Math.round(duration*rate));
    const total=Math.max(1,end-start);
    for(let i=start;i<end;i++){
      const t=(i-start)/rate,left=(end-i)/rate;
      const envelope=Math.min(1,(i-start)/Math.min(total,rate*.003),left/.007);
      data[i]+=amp*voice(t)*Math.max(0,envelope);
    }
  }
  function noiseVoice(seed,decay,color=.6,metal=0){
    const rand=rng(seed);let last=0;
    return t=>{const x=rand(),hp=x-last*color;last=x;return (hp+(metal?metal*Math.sin(TAU*5300*t)*Math.sin(TAU*7100*t):0))*Math.exp(-t/decay);};
  }
  const tone=(f,decay,harmonics=[1])=>t=>harmonics.reduce((sum,a,i)=>sum+a*Math.sin(TAU*f*(i+1)*t),0)*Math.exp(-t/decay);
  const chord=(track,when,notes,duration,amp,decay,harmonics)=>notes.forEach((note,i)=>event(track,when+i*.008,duration,tone(hz(note),decay,harmonics),amp/notes.length));
  const chords=[[57,60,64,67],[53,57,60,64],[60,64,67,71],[55,59,62,65]]; // Am7 Fmaj7 Cmaj7 G7
  const roots=[33,29,36,31];
  const melody=[[69,72,76,74],[72,69,67,64],[67,71,72,76],[74,71,67,69]];
  for(let bar=0;bar<4;bar++){
    const o=bar*4;
    for(const [j,t] of [0,.75,2,2.5].entries())event(0,o+t,.27,x=>Math.sin(TAU*(46*x+65*(1-Math.exp(-x/.025))*.025))*Math.exp(-x/.075),j===1?.7:1);
    for(const t of [1,3]){
      const n=noiseVoice(101+bar*17+t,.055,.7);
      event(1,o+t,.22,x=>.68*n(x)+.65*Math.sin(TAU*175*x)*Math.exp(-x/.037),1);
      const clap=noiseVoice(241+bar*17+t,.035,.8);
      for(const dt of [0,.028,.056])event(4,o+t+dt,.09,clap,.5);
    }
    for(let i=0;i<8;i++){
      event(2,o+i*.5,.075,noiseVoice(300+bar*19+i,.023,.96,.45),i%2?.54:1);
      event(5,o+i*.5+.22,.11,noiseVoice(400+bar*19+i,.034,.88),i%2?1:.6);
    }
    for(const t of [1.5,3.5])event(3,o+t,.24,noiseVoice(510+bar*7+t,.085,.95,.6),.7);
    for(const t of [0,2])event(7,o+t,.4,noiseVoice(710+bar*17+t,.15,.86,.8),.6);
    for(const [i,t] of (bar%2?[2.75,3.25,3.5]:[3.5]).entries())event(6,o+t,.18,x=>Math.sin(TAU*(95*x+38*(1-Math.exp(-x/.04))*.04))*Math.exp(-x/.065),.8+i*.1);
    for(const t of [.5,2.75])event(15,o+t,.14,tone(hz(76+bar%2),.042,[1,.4,.3]),.5);
    for(const [i,t] of [0,.75,1.5,2,2.75,3.5].entries()){
      const f=hz(roots[bar]+[0,0,7,0,12,7][i]);
      event(8,o+t,Math.min(.33,(4-t)*beat),x=>(Math.sin(TAU*f*x)+.36*Math.sin(TAU*2*f*x)+.13*Math.sin(TAU*3*f*x))*Math.exp(-x/.24),i%3===0?1:.8);
    }
    for(const t of [.5,2.5])chord(9,o+t,chords[bar],.42,.8,.2,[1,.4,.12,.08]);
    for(const [i,t] of [1.25,3.25].entries())event(10,o+t,.34,tone(hz(chords[bar][i+2]+12),.20,[1,.6,.16]),.8);
    for(let i=0;i<8;i++){
      const f=hz(chords[bar][[0,2,1,3,2,1,3,2][i]]+12);
      event(11,o+i*.5+.035,.21,tone(f,.062,[1,.7,.25,.13]),i%2?.6:1);
      event(12,o+i*.5+.235,.21,tone(f/2,.095,[1,.25,.45,.12]),i%2?1:.6);
    }
    for(const note of chords[bar]){
      const f=hz(note);
      event(13,o,beat*3.96,t=>(Math.sin(TAU*f*t)+.25*Math.sin(TAU*(f*1.003)*t))*Math.min(1,t/.16,Math.max(0,(beat*3.96-t)/.16)),.25);
    }
    for(const [i,t] of [0.25,1.5,2.25,3.25].entries()){
      const f=hz(melody[bar][i]);
      event(14,o+t,Math.min(.32,(4-t)*beat),x=>(Math.sin(TAU*f*x+.12*Math.sin(TAU*4*x))+.18*Math.sin(TAU*2*f*x))*Math.exp(-x/.22),.7);
    }
  }
  const peaks=[.48,.37,.24,.25,.22,.21,.33,.23,.42,.3,.25,.25,.25,.3,.28,.2];
  return tracks.map((data,i)=>{fade(data,rate);normalize(data,peaks[i]);return data;});
}
export function createModeBuffers(context,mode){
  if(mode==='sine')return [];
  const pcm=mode==='demo'?generateDemoStems(context.sampleRate):[generateNoise(mode,context.sampleRate)];
  return pcm.map(samples=>{
    const b=context.createBuffer(1,samples.length,context.sampleRate);
    b.copyToChannel(samples,0);return b;
  });
}
