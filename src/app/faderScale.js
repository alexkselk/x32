// Project teaching fader law. More resolution around unity than low levels.
// The bottom stop is explicit digital silence; -90 dB remains a finite value.
export const FADER_MAX=1000;
const points=Object.freeze([[1,-90],[80,-60],[170,-40],[300,-30],[440,-20],[570,-10],[670,-5],[790,0],[1000,10]].map(Object.freeze));
export function positionToDb(position){
  const pos=Math.max(0,Math.min(FADER_MAX,Number(position)));
  if(!Number.isFinite(pos))throw new RangeError('Invalid fader position');
  if(pos===0)return '-inf';
  if(pos<=1)return -90;
  for(let i=1;i<points.length;i++){
    const [x2,y2]=points[i], [x1,y1]=points[i-1];
    if(pos<=x2)return Math.round((y1+(pos-x1)/(x2-x1)*(y2-y1))*10)/10;
  }
  return 10;
}
export function dbToPosition(value){
  if(value==='-inf'||value===-Infinity)return 0;
  if(typeof value!=='number'||!Number.isFinite(value)||value< -90||value>10)throw new RangeError('Invalid fader dB');
  for(let i=1;i<points.length;i++){
    const [x2,y2]=points[i], [x1,y1]=points[i-1];
    if(value<=y2)return Math.round(x1+(value-y1)/(y2-y1)*(x2-x1));
  }
  return FADER_MAX;
}
export const displayDb=value=>value==='-inf'?'−∞':(value>0?'+':'')+String(Math.round(value*10)/10);
