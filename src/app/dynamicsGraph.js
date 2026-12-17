import { stageConfig,transferLevel } from '../audio/dsp/channelDSP.js';

// Equal level ranges: the plot shows the steady-state transfer, not an
// attack/release envelope. Live point follows the real DSP detector and gain.
const MIN=-96,MAX=24;
const ticks=[-96,-72,-48,-24,0,24];
const clamp=(v)=>Math.max(MIN,Math.min(MAX,v));
const format=(v)=>v>0?'+'+v:String(v).replace('-','−');
const humanDb=v=>Number.isFinite(v)?format(Number(v.toFixed(1)))+' dBFS':'—';
const stepModes=['gate','ducker'];

export function transferSegments(kind,p){
  // Separate branches at a hard switch; never invent a sloping transition.
  const breaks=kind==='gate'&&stepModes.includes(p.mode)&&p.thresholdDb>MIN&&p.thresholdDb<MAX
    ?[MIN,p.thresholdDb,MAX]:[MIN,MAX];
  return breaks.slice(0,-1).map((lo,i)=>{
    const hi=breaks[i+1],n=Math.max(2,Math.ceil((hi-lo)*4));
    return Array.from({length:n+1},(_,j)=>{
      const x=lo+(hi-lo)*j/n;
      return [x,transferLevel(kind,p,j===n&&i<breaks.length-2?x-1e-7:x)];
    });
  });
}

export function paintDynamicsGraph(canvas,kind,parameters,reading){
  const ctx=canvas.getContext?.('2d');if(!ctx)return;
  const p=stageConfig(parameters,kind);
  if(!Number.isFinite(p.thresholdDb))return;
  const W=canvas.width,H=canvas.height,left=46,right=W-20,top=25,bottom=H-38;
  const x=v=>left+(v-MIN)/(MAX-MIN)*(right-left);
  const y=v=>bottom-(v-MIN)/(MAX-MIN)*(bottom-top);
  const accent=kind==='gate'?'#81dfac':'#8fc9e8';
  const line=(x1,y1,x2,y2)=>{ctx.beginPath();ctx.moveTo(x1,y1);ctx.lineTo(x2,y2);ctx.stroke();};
  ctx.fillStyle='#12191e';ctx.fillRect(0,0,W,H);
  ctx.font='11px system-ui';ctx.lineWidth=1;
  ctx.fillStyle='#a5b3b8';ctx.textAlign='left';ctx.fillText('OUT · dBFS',left,15);
  ctx.textAlign='right';ctx.fillText('IN · dBFS',right,H-5);
  for(const db of ticks){
    const xx=x(db),yy=y(db);
    ctx.strokeStyle=db===0?'#52616a':'#303e44';
    line(left,yy,right,yy);line(xx,top,xx,bottom);
    ctx.fillStyle='#a5b3b8';ctx.textAlign='right';ctx.fillText(format(db),left-7,yy+4);
    ctx.textAlign='center';ctx.fillText(format(db),xx,bottom+15);
  }
  ctx.save();ctx.beginPath();ctx.rect(left,top,right-left,bottom-top);ctx.clip();
  if(kind==='dynamics'&&p.mode==='compressor'&&p.kneeDb>0){
    ctx.fillStyle='#85b6cf12';ctx.fillRect(x(p.thresholdDb-p.kneeDb/2),top,x(p.thresholdDb+p.kneeDb/2)-x(p.thresholdDb-p.kneeDb/2),bottom-top);
  }
  // 1:1 line and threshold.
  ctx.strokeStyle='#76848b';ctx.setLineDash([4,5]);line(x(MIN),y(MIN),x(MAX),y(MAX));
  ctx.strokeStyle='#edb265';ctx.setLineDash([3,5]);line(x(p.thresholdDb),top,x(p.thresholdDb),bottom);
  ctx.setLineDash(p.enabled?[]:[5,5]);ctx.strokeStyle=p.enabled?accent:'#8ba1a8';ctx.lineWidth=2.4;ctx.lineJoin='round';
  for(const points of transferSegments(kind,p)){
    ctx.beginPath();points.forEach(([a,b],i)=>{if(i===0)ctx.moveTo(x(a),y(b));else ctx.lineTo(x(a),y(b));});ctx.stroke();
  }
  // A bypassed processor really passes unity, while its prepared curve is dimmed.
  if(!p.enabled){ctx.strokeStyle=accent;ctx.lineWidth=1.8;ctx.setLineDash([]);line(x(MIN),y(MIN),x(MAX),y(MAX));}
  if(p.enabled&&Number.isFinite(reading?.detectorDb)&&Number.isFinite(reading?.appliedGainDb)&&reading.detectorDb>=MIN){
    const inDb=reading.detectorDb,outDb=inDb+reading.appliedGainDb;
    const px=x(clamp(inDb)),py=y(clamp(outDb));
    ctx.lineWidth=1;ctx.strokeStyle='#e8bd7770';ctx.setLineDash([3,3]);line(px,py,px,bottom);line(left,py,px,py);
    ctx.setLineDash([]);ctx.beginPath();ctx.arc(px,py,4.5,0,Math.PI*2);ctx.fillStyle='#edb265';ctx.fill();ctx.strokeStyle='#192327';ctx.stroke();
  }
  ctx.restore();
  // Threshold label in the header, not over the curve.
  ctx.font='11px system-ui';ctx.fillStyle='#edb265';ctx.textAlign='right';ctx.fillText('THR '+format(p.thresholdDb)+' dB',right,15);
}

export function mountDynamicsGraph(canvas,status,kind,{store,visible}){
  let reading=null;
  function draw(){
    if(!visible())return;
    const s=store.getState(),id=s.session.selectedChannelId,p=s.console.channels[id].parameters;
    if(reading?.channelId!==id)reading=null;
    paintDynamicsGraph(canvas,kind,p,reading);
    const enabled=p[kind+'.enabled'];
    status.textContent=!enabled?'BYPASS · настройка пунктиром':
      Number.isFinite(reading?.detectorDb)&&reading.detectorDb>=MIN?'Detector '+humanDb(reading.detectorDb)+' · рабочая точка':'Рабочая точка · нет сигнала';
  }
  return {draw,update(t){
    reading=t?.valid?t.taps?.['processing:'+kind]??null:null;
    draw();
  }};
}
