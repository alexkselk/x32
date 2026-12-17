// Teaching-model DSP. Coefficients and dynamics algorithms are not X32 firmware.
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
const amp=db=>10**(db/20);
export function bandCoefficients(type, hz, db, q, rate){
  const w=2*Math.PI*clamp(hz,10,rate*.495)/rate,c=Math.cos(w),s=Math.sin(w),A=amp(db/2);
  // VEQ approximates a gain-dependent bandwidth; fixed slope for shelving.
  const Q=type==='veq'?q/Math.sqrt(Math.max(A,1/A)):q;
  let a=s/(2*Q), b0,b1,b2,a0,a1,a2;
  if(type==='low-cut'||type==='high-cut'){
    a=s/Math.sqrt(2);const high=type==='low-cut';
    b0=(1+(high?c:-c))/2;b1=(high?-2:2)*b0;b2=b0;a0=1+a;a1=-2*c;a2=1-a;
  }else if(type==='low-shelf'||type==='high-shelf'){
    const k=2*Math.sqrt(A)*s/Math.sqrt(2),u=A+1,v=A-1;
    if(type==='low-shelf'){b0=A*(u-v*c+k);b1=2*A*(v-u*c);b2=A*(u-v*c-k);a0=u+v*c+k;a1=-2*(v+u*c);a2=u+v*c-k;}
    else{b0=A*(u+v*c+k);b1=-2*A*(v+u*c);b2=A*(u+v*c-k);a0=u-v*c+k;a1=2*(v-u*c);a2=u-v*c-k;}
  }else{b0=1+a*A;b1=-2*c;b2=1-a*A;a0=1+a/A;a1=-2*c;a2=1-a/A;}
  return [b0/a0,b1/a0,b2/a0,a1/a0,a2/a0];
}
export function responseDb(coeff,hz,rate){
  const w=2*Math.PI*hz/rate,c=Math.cos(w),s=-Math.sin(w),c2=Math.cos(2*w),s2=-Math.sin(2*w);
  const [b0,b1,b2,a1,a2]=coeff;
  return 10*Math.log10(Math.max(1e-20,((b0+b1*c+b2*c2)**2+(b1*s+b2*s2)**2)/Math.max(1e-20,(1+a1*c+a2*c2)**2+(a1*s+a2*s2)**2)));
}
export function readBands(p){
  return Array.from({length: p['eq.5.type']===undefined?4:6},(_,i)=>{const a='eq.'+(i+1)+'.';return {type:p[a+'type'],hz:p[a+'frequencyHz'],db:p[a+'gainDb'],q:p[a+'q']};});
}
export function stageConfig(p,kind){
  if(kind==='hpf')return {enabled:p['channel.hpfEnabled'],hz:p['channel.hpfHz']};
  if(kind==='eq')return {enabled:p['eq.enabled'],bands:readBands(p)};
  const config={};
  for(const [key,value] of Object.entries(p))if(key.startsWith(kind+'.'))config[key.slice(kind.length+1)]=value;
  return config;
}
export function targetReduction(kind,p,level){
  const d=level-p.thresholdDb;
  if(kind==='gate'){
    if(p.mode==='gate')return d<0?p.rangeDb:0;
    if(p.mode==='ducker')return d>=0?p.rangeDb:0;
    return clamp(-d*(Number(p.mode.slice(-1))-1),0,p.rangeDb);
  }
  if(p.mode==='expander')return clamp(-d*(p.ratio-1),0,80);
  const k=p.kneeDb,factor=1-1/p.ratio;
  return k>0&&Math.abs(d)<k/2?factor*(d+k/2)**2/(2*k):factor*Math.max(0,d);
}
// Effective gain includes parallel dry/wet mix, makeup and bypass crossfade.
export function dynamicsGain(kind,p,reductionDb,wet=1){
  const mix=kind==='dynamics'?p.mix/100:1,makeup=kind==='dynamics'?p.makeupDb:0;
  return 1+wet*mix*(amp(makeup-reductionDb)-1);
}
export function transferLevel(kind,p,level){
  return level+20*Math.log10(Math.max(1e-8,dynamicsGain(kind,p,targetReduction(kind,p,level))));
}
export function createStage(kind,rate,initial){
  let p=initial,gr=0,hold=0,peak=0,power=0,detectorDb=null,wet=p.enabled?1:0,filters=[];
  const makeFilter=(coef)=>({coef:[...coef],target:coef,changing:false,z1:0,z2:0});
  function updateFilters(){
    const coeff=kind==='hpf'?[bandCoefficients('low-cut',p.hz,0,1,rate)]:kind==='eq'?p.bands.map(b=>bandCoefficients(b.type,b.hz,b.db,b.q,rate)):[];
    filters=coeff.map((c,i)=>filters[i]?{...filters[i],target:c,changing:c.some((v,j)=>v!==filters[i].coef[j])}:makeFilter(c));
  }
  updateFilters();
  function configure(next){p=next;updateFilters();}
  function process(input,output){
    if(!p.enabled&&wet===0){detectorDb=null;for(const f of filters)if(f.changing){f.coef=[...f.target];f.changing=false;}if(input)output.set(input);else output.fill(0);return;}
    const smooth=1-Math.exp(-1/(.005*rate)),detectorAlpha=1-Math.exp(-1/(.01*rate)),peakDecay=Math.exp(-1/(.015*rate));
    const attack=1-Math.exp(-1000/(Math.max(.1,p.attackMs??5)*rate)),release=1-Math.exp(-1000/(Math.max(.1,p.releaseMs??100)*rate));
    for(let i=0;i<output.length;i++){
      const x=input?.[i]??0;
      wet+=((p.enabled?1:0)-wet)*smooth;
      if(wet<1e-7&&!p.enabled){wet=0;gr=0;hold=0;peak=0;power=0;detectorDb=null;for(const f of filters)f.z1=f.z2=0;output[i]=x;continue;}
      let y=x;
      if(kind==='eq'||kind==='hpf'){
        for(const f of filters){
          if(f.changing){let max=0;for(let j=0;j<5;j++){const d=f.target[j]-f.coef[j];f.coef[j]+=d*smooth;max=Math.max(max,Math.abs(d));}if(max<1e-8){f.coef=[...f.target];f.changing=false;}}
          const [b0,b1,b2,a1,a2]=f.coef;const v=b0*y+f.z1;f.z1=b1*y-a1*v+f.z2;f.z2=b2*y-a2*v;y=v;}
      }else{
        peak=Math.max(Math.abs(x),peak*peakDecay);power+=detectorAlpha*(x*x-power);
        const detect=kind==='dynamics'&&p.detector==='rms'?Math.sqrt(power):peak;
        detectorDb=20*Math.log10(Math.max(1e-8,detect));
        const target=targetReduction(kind,p,detectorDb);
        const opening=kind==='gate'&&p.mode!=='ducker'?target<gr:target>gr;
        if(opening){hold=Math.round(p.holdMs*rate/1000);}
        let desired=target;
        if(!opening&&hold>0){hold--;desired=gr;}
        const coefficient=opening?attack:release;
        if(kind==='dynamics'&&p.envelope==='linear'){
          const delta=60*1000/(Math.max(.1,opening?p.attackMs:p.releaseMs)*rate);
          gr+=clamp(desired-gr,-delta,delta);
        }else gr+=(desired-gr)*coefficient;
        const mix=kind==='dynamics'?p.mix/100:1,makeup=kind==='dynamics'?p.makeupDb:0;
        y=x*((1-mix)+mix*amp(makeup-gr));
      }
      const result=x+(y-x)*wet;
      if(Number.isFinite(result)&&Math.abs(result)<1e10)output[i]=result;
      else{output[i]=0;for(const f of filters)f.z1=f.z2=0;gr=0;peak=0;power=0;}
    }
  }
  return {configure,process,get reductionDb(){return gr*wet;},
    get detectorDb(){return detectorDb;},
    get appliedGainDb(){return detectorDb===null?null:20*Math.log10(Math.max(1e-8,dynamicsGain(kind,p,gr,wet)));}};
}
