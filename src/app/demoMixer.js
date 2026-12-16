import { DEMO_TRACKS } from '../audio/sources/virtualSources.js';

// Always use shared console parameters, never a separate demo-only gain.
export function mountDemoMixer(store){
  const host=document.getElementById('demo-tracks'),tracks=[];
  for(const t of DEMO_TRACKS){
    const strip=document.createElement('div');strip.className='demo-strip';
    const name=document.createElement('h3');name.textContent=t.channelId.replace('in:','CH ')+' · '+t.label;
    const label=document.createElement('label');label.textContent='Уровень';
    const range=document.createElement('input');range.type='range';range.min='-91';range.max='10';range.step='1';
    range.setAttribute('aria-label',t.label+' уровень');
    const read=document.createElement('span');read.className='demo-level';
    label.append(range,read);
    const mute=document.createElement('button');mute.type='button';mute.className='secondary demo-mute';mute.textContent='Mute';
    mute.setAttribute('aria-label',t.label+' Mute');
    const send=(parameterId,value)=>store.dispatch({type:'parameter.set',actor:'user',targetId:t.channelId,parameterId,value});
    range.addEventListener('input',()=>send('channel.faderDb',Number(range.value)===-91?'-inf':Number(range.value)));
    mute.addEventListener('click',()=>send('channel.muted',!store.getState().console.channels[t.channelId].parameters['channel.muted']));
    strip.append(name,label,mute);host.append(strip);tracks.push({t,range,read,mute});
  }
  function update(state){
    for(const {t,range,read,mute} of tracks){
      const p=state.console.channels[t.channelId].parameters,v=p['channel.faderDb'];
      range.value=String(v==='-inf'?-91:v);read.textContent=v==='-inf'?'−∞ dB':v+' dB';
      mute.setAttribute('aria-pressed',String(p['channel.muted']));mute.className='secondary demo-mute'+(p['channel.muted']?' active':'');
    }
  }
  store.subscribe(update);update(store.getState());
}
