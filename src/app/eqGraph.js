import { bandCoefficients,responseDb,readBands } from '../audio/dsp/channelDSP.js';

const clamp=(v,min,max)=>Math.max(min,Math.min(max,v));
const round=(v,step)=>Math.round(v/step)*step;
const cut=type=>type==='low-cut'||type==='high-cut';
const adjustableQ=type=>type==='peak'||type==='veq';
const quantize=(v,min,max,step=1)=>Number(clamp(round(v,step),min,max).toFixed(2));
const bounds=(canvas)=>({left:42,right:canvas.width-45,top:15,bottom:canvas.height-27});
const xFor=(f,b)=>b.left+(b.right-b.left)*Math.log10(clamp(f,20,20000)/20)/3;
const yFor=(db,b)=>b.top+(b.bottom-b.top)*(18-clamp(db,-18,18))/36;
const freqFor=(x,b)=>20*1000**clamp((x-b.left)/(b.right-b.left),0,1);
const gainFor=(y,b)=>18-36*(y-b.top)/(b.bottom-b.top);
const spectrumY=(db,b)=>b.bottom-(b.bottom-b.top)*clamp((db+90)/90,0,1);
const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);

export function eqMarkers(p,b){
  const marks=readBands(p).map((v,i)=>({id:i,band:v,x:xFor(v.hz,b),y:yFor(cut(v.type)?-3:v.db,b),enabled:p['eq.enabled']}));
  if(p['channel.hpfHz']!==undefined)marks.push({id:'hpf',x:xFor(p['channel.hpfHz'],b),y:yFor(-3,b),enabled:p['channel.hpfEnabled']});
  return marks;
}

/** One selected channel, one graph; no changes to signal path, faders or EQ enable. */
export function mountEqGraph(canvas,{store,visible,getBand,selectBand,status}){
  let rate=48000,rta=null,rtaEnabled=true,gesture=null;
  const pointers=new Map();
  const current=()=>{const s=store.getState(),id=s.session.selectedChannelId;return {s,id,p:s.console.channels[id].parameters};};
  function draw(){
    if(!visible())return;
    const {id,p}=current(),b=bounds(canvas),ctx=canvas.getContext?.('2d');
    if(rta?.channelId!==id)rta=null;
    const spectrum=rtaEnabled?rta:null,hasSignal=spectrum?.valuesDb.some(v=>Number.isFinite(v)&&v>-90);
    status.textContent=rtaEnabled?'RTA · POST EQ'+(id==='main:LR'?' · L':'')+(hasSignal?'':' · нет сигнала'):'RTA OFF';
    if(!ctx)return;
    const W=canvas.width,H=canvas.height;
    ctx.fillStyle='#12191e';ctx.fillRect(0,0,W,H);ctx.font='12px system-ui';ctx.lineWidth=1;
    for(const db of [-18,-12,-6,0,6,12,18]){
      const y=yFor(db,b);ctx.strokeStyle=db===0?'#69787c':'#303e44';ctx.beginPath();ctx.moveTo(b.left,y);ctx.lineTo(b.right,y);ctx.stroke();
      ctx.fillStyle='#a5b3b8';ctx.textAlign='right';ctx.fillText(String(db),b.left-6,y+4);
    }
    ctx.textAlign='center';ctx.fillText('dB',19,10);
    for(const f of [20,50,100,200,500,1000,2000,5000,10000,20000]){
      const x=xFor(f,b);ctx.strokeStyle='#303e44';ctx.beginPath();ctx.moveTo(x,b.top);ctx.lineTo(x,b.bottom);ctx.stroke();
      ctx.fillStyle='#9caeb4';ctx.fillText(f>=1000?f/1000+'k':String(f),x,H-8);
    }
    if(rtaEnabled){
      ctx.fillStyle='#8ebed8';ctx.textAlign='left';ctx.fillText('dBFS',b.right+3,10);
      for(const db of [-90,-60,-30,0])ctx.fillText(String(db),b.right+6,spectrumY(db,b)+4);
    }
    ctx.save();ctx.beginPath();ctx.rect(b.left,b.top,b.right-b.left,b.bottom-b.top);ctx.clip();
    if(hasSignal){
      // Max FFT bin within each logarithmic horizontal interval. No synthetic bins.
      ctx.beginPath();ctx.moveTo(b.left,b.bottom);
      for(let x=b.left;x<=b.right;x++){
        const lo=Math.max(1,Math.ceil(freqFor(x-.5,b)/spectrum.binHz)),hi=Math.min(spectrum.valuesDb.length-1,Math.max(lo,Math.floor(freqFor(x+.5,b)/spectrum.binHz)));
        let db=-90;for(let i=lo;i<=hi;i++)db=Math.max(db,spectrum.valuesDb[i]);
        ctx.lineTo(x,spectrumY(db,b));
      }
      ctx.lineTo(b.right,b.bottom);ctx.closePath();ctx.fillStyle='#487c9b78';ctx.fill();
    }
    const hp=p['channel.hpfEnabled']?bandCoefficients('low-cut',p['channel.hpfHz'],0,1,rate):null;
    const coefficients=p['eq.enabled']?readBands(p).map(v=>bandCoefficients(v.type,v.hz,v.db,v.q,rate)):[];
    function curve(coeffs,color,dashed=false){
      ctx.beginPath();ctx.setLineDash(dashed?[5,4]:[]);
      for(let i=0;i<=500;i++){const f=20*1000**(i/500),db=coeffs.reduce((sum,c)=>sum+responseDb(c,f,rate),0),x=xFor(f,b),y=yFor(db,b);if(i===0)ctx.moveTo(x,y);else ctx.lineTo(x,y);}
      ctx.lineWidth=2;ctx.strokeStyle=color;ctx.stroke();ctx.setLineDash([]);
    }
    if(hp)curve([hp],'#edb265',true);
    curve(hp?[hp,...coefficients]:coefficients,p['eq.enabled']||hp?'#81dfac':'#849297');
    ctx.restore();
    const marks=eqMarkers(p,b),selected=getBand();
    marks.sort((a,c)=>Number(a.id===selected)-Number(c.id===selected));
    for(const m of marks){
      const active=m.id===selected,hpf=m.id==='hpf';
      ctx.beginPath();ctx.arc(m.x,m.y,active?9:8,0,2*Math.PI);
      ctx.fillStyle=hpf?'#edb265':active?'#f0c579':'#80c6a9';ctx.globalAlpha=m.enabled?1:.5;ctx.fill();ctx.globalAlpha=1;
      ctx.strokeStyle=active?'#fff5ce':'#12191e';ctx.lineWidth=active?2:1;ctx.stroke();
      ctx.font='bold 10px system-ui';ctx.textAlign='center';ctx.fillStyle='#172126';ctx.fillText(hpf?'LC':String(m.id+1),m.x,m.y+3.5);
    }
  }
  function point(e){
    const r=canvas.getBoundingClientRect();
    return {x:(e.clientX-r.left)*canvas.width/r.width,y:(e.clientY-r.top)*canvas.height/r.height};
  }
  function hit(e){
    const {p}=current(),q=point(e),r=canvas.getBoundingClientRect();
    return eqMarkers(p,bounds(canvas)).map(m=>({m,d:Math.hypot((q.x-m.x)*r.width/canvas.width,(q.y-m.y)*r.height/canvas.height)}))
      .filter(v=>v.d<=20).sort((a,b)=>a.d-b.d||Number(b.m.id===getBand())-Number(a.m.id===getBand()))[0]?.m;
  }
  function valid(g){const {s,id}=current();return g&&visible()&&g.id===id&&s.revision===g.revision;}
  function changeQ(index,q,g){
    const {s,id,p}=current(),prefix='eq.'+(index+1)+'.';
    if(!adjustableQ(p[prefix+'type']))return;
    const r=store.dispatch({type:'parameter.set',actor:'user',targetId:id,parameterId:prefix+'q',value:quantize(q,.1,10,.1),expectedRevision:g?.revision??s.revision});
    if(g){if(r.ok)g.revision=r.revision;else gesture=null;}
  }
  canvas.addEventListener('pointerdown',e=>{
    if(!visible()||(e.pointerType==='mouse'&&e.button!==0))return;
    const {s,id,p}=current(),q=point(e);
    pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});
    canvas.setPointerCapture?.(e.pointerId);
    if(pointers.size===2&&e.pointerType==='touch'){
      const index=gesture?.mark??getBand(),v=readBands(p)[index];
      if(v&&adjustableQ(v.type)&&(!gesture||valid(gesture))){
        const [a,b]=pointers.values();
        gesture={id,revision:s.revision,mark:index,pinch:true,distance:Math.max(1,distance(a,b)),q:v.q};
      }else gesture=null;
      e.preventDefault();return;
    }
    if(pointers.size!==1){gesture=null;return;}
    const m=hit(e);if(!m){gesture=null;return;}
    selectBand(m.id);
    gesture={id,revision:s.revision,mark:m.id,pointer:e.pointerId,offsetX:m.x-q.x,offsetY:m.y-q.y};
    e.preventDefault();
  });
  canvas.addEventListener('pointermove',e=>{
    if(!pointers.has(e.pointerId))return;
    pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});
    if(!valid(gesture)){gesture=null;return;}
    const g=gesture;
    if(g.pinch){if(pointers.size===2){const [a,b]=pointers.values();changeQ(g.mark,g.q*distance(a,b)/g.distance,g);}return;}
    if(g.pointer!==e.pointerId)return;
    const q=point(e),b=bounds(canvas),{p}=current(),f=freqFor(q.x+g.offsetX,b);
    let command;
    if(g.mark==='hpf')command={type:'parameter.set',parameterId:'channel.hpfHz',value:quantize(f,20,400)};
    else{
      command={type:'eq.band.set',band:g.mark+1,frequencyHz:quantize(f,20,20000)};
      if(!cut(p['eq.'+(g.mark+1)+'.type']))command.gainDb=quantize(gainFor(q.y+g.offsetY,b),-15,15,.1);
    }
    const r=store.dispatch({...command,actor:'user',targetId:g.id,expectedRevision:g.revision});
    if(r.ok)g.revision=r.revision;else gesture=null;
  });
  for(const name of ['pointerup','pointercancel','lostpointercapture'])canvas.addEventListener(name,e=>{
    if(!pointers.delete(e.pointerId))return;
    gesture=null;
  });
  canvas.addEventListener('wheel',e=>{
    if(!visible()||gesture)return;
    const mark=hit(e),index=mark?.id??getBand(),{p}=current(),v=readBands(p)[index];
    if(!v||!adjustableQ(v.type))return;
    e.preventDefault();selectBand(index);
    const delta=e.deltaY*(e.deltaMode===1?16:e.deltaMode===2?120:1);
    // Ensure slow mouse wheels can advance by at least one 0.1 step.
    const raw=v.q*Math.exp(-delta*.004),next=delta? v.q+Math.sign(-delta)*Math.max(.1,Math.abs(raw-v.q)):v.q;
    changeQ(index,next);
  },{passive:false});
  return {draw,setRta(on){rtaEnabled=on;rta=null;draw();},wantsSpectrum:()=>visible()&&rtaEnabled,
    update(t){if(t?.sampleRate)rate=t.sampleRate;
      if(t?.valid)rta=t.taps?.['processing:rta']??null;
      else if(t?.reason!=='settling')rta=null;
      if(visible())draw();
    }};
}
