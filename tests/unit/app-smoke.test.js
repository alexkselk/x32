import test from 'node:test';
import assert from 'node:assert/strict';

// Minimal DOM contract stub, NOT a real browser/E2E test.
class Element {
  constructor(tag='div') { this.tag=tag;this.children=[];this.value='';this.textContent='';this.dataset={};this.style={};this.handlers={};this.attributes={};this.disabled=false;this.checked=false; }
  append(...children) { for(const child of children){if(this.tag==='select'&&this.children.length===0)this.value=child.value;this.children.push(child);} }
  replaceChildren(...children){this.children=[];this.append(...children);}
  setAttribute(name,value){this.attributes[name]=value;}
  addEventListener(name,fn){(this.handlers[name]??=[]).push(fn);}
  focus(){}
  async emit(event){for(const fn of this.handlers[event]??[])await fn({preventDefault(){}});}
}
test('APP-001: diagnostic module wiring uses actual store and displays command revisions',async()=>{
  const selects=new Set(['source-mode','channel','control','test-port','listen-target','route-kind','route-target','route-source','route-tap','send-source','send-bus','send-tap']);
  const map=new Map();
  const document={
    getElementById(id){if(!map.has(id))map.set(id,new Element(selects.has(id)?'select':'div'));return map.get(id);},
    createElement(tag){return new Element(tag);},
  };
  const old=globalThis.document;globalThis.document=document;
  try {
    await import('../../src/app/main.js');
    assert.equal(map.get('revision').textContent,'0');
    assert.equal(map.get('channel-count').textContent,'72');
    assert.equal(map.get('send-count').textContent,'876');
    assert.equal(map.get('left-strips').children.length,16);
    assert.equal(map.get('right-strips').children.length,8);
    map.get('value').value='-7';
    await map.get('command-form').emit('submit');
    assert.equal(map.get('revision').textContent,'1');
    assert.equal(map.get('left-strips').children[0].children[6].textContent,'-7 dB');
    const leftBank=map.get('left-bank').children;
    const rightBank=map.get('right-bank').children;
    assert.equal(leftBank.length,4);assert.equal(rightBank.length,4);
    assert.equal(leftBank[0].attributes['aria-pressed'],'true');
    assert.equal(rightBank[0].attributes['aria-pressed'],'true');
    await leftBank[1].emit('click');
    assert.equal(leftBank[1].attributes['aria-pressed'],'true');
    assert.equal(leftBank[0].attributes['aria-pressed'],'false');
    assert.equal(map.get('revision').textContent,'2');
    assert.equal(map.get('left-strips').children[0].children[0].textContent,'CH 17');
    assert.equal(map.get('events').children[0].children[1].textContent,'bank.select');
    assert.equal(map.get('main-strip').children.length,1);
    assert.equal(map.get('audio-demo').disabled,true);
    assert.equal(map.get('audio-start').disabled,true); // no native AudioContext in Node
    assert.equal(map.get('audio-state').textContent,'Не запущен');
    await map.get('audio-prepare').emit('click');
    assert.equal(map.get('revision').textContent,'5');
    assert.equal(map.get('value').value,'0');
    assert.equal(map.get('reading-main').textContent,'Нет измерения');
    map.get('route-source').value='port:aes50-a-in:17';
    await map.get('route-preview').emit('click');
    assert.equal(map.get('revision').textContent,'5');
    assert.equal(map.get('route-confirm').disabled,false);
    await map.get('route-confirm').emit('click');
    assert.equal(map.get('revision').textContent,'6');
    assert.match(map.get('route-current').textContent,/aes50-a-in:17/);
    map.get('send-level').value='-6';
    map.get('send-tap').value='post-fader';
    await map.get('send-apply').emit('click');
    assert.equal(map.get('revision').textContent,'8');
    assert.equal(map.get('send-level').value,'-6');
    assert.equal(map.get('send-tap').value,'post-fader');
    const first=map.get('left-strips').children[0],slider=first.children[5].children[1];
    slider.value='790';await slider.emit('input');
    assert.equal(map.get('revision').textContent,'9');
    assert.equal(first.children[6].textContent,'0 dB');
    assert.equal(map.get('left-strips').children[0],first); // never replace an active slider
    await first.children[2].emit('click');assert.equal(map.get('channel').value,'in:17');
    await first.children[3].emit('click');assert.equal(first.children[3].attributes['aria-pressed'],'true');
    await first.children[4].emit('click');assert.equal(first.children[4].attributes['aria-pressed'],'true');
    map.get('surface-pan').value='.5';await map.get('surface-pan').emit('input');
    assert.equal(map.get('surface-pan-value').textContent,'R 50');
    const master=map.get('main-strip').children[0],masterSlider=master.children[5].children[1];
    masterSlider.value='570';await masterSlider.emit('input');assert.equal(master.children[6].textContent,'-10 dB');
    assert.equal(map.get('revision').textContent,'14');
    map.get('channel').value='bus:01';await map.get('channel').emit('change');
    await map.get('sof').emit('click');assert.equal(map.get('sof').attributes['aria-pressed'],'true');
    slider.value='570';await slider.emit('input');assert.equal(first.children[6].textContent,'-10 dB');
    map.get('send-source').value='in:17';await map.get('send-source').emit('change');
    assert.equal(map.get('send-level').value,'-10');
    await first.children[3].emit('click');assert.equal(map.get('send-mute').checked,true);
    assert.equal(map.get('revision').textContent,'18');
    await slider.emit('pointerdown');await leftBank[0].emit('click');
    const rev=map.get('revision').textContent;
    slider.value='790';await slider.emit('input');slider.value='570';await slider.emit('input');
    assert.equal(map.get('revision').textContent,rev); // stale gesture cannot change a newly bound send
    await slider.emit('pointerup');slider.value='790';await slider.emit('input');
    assert.equal(map.get('revision').textContent,String(Number(rev)+1));
    map.get('send-source').value='in:01';await map.get('send-source').emit('change');
    assert.equal(map.get('send-level').value,'0');
    map.get('channel').value='matrix:01';await map.get('channel').emit('change');
    assert.equal(map.get('processing-tabs').children[5].textContent,'FEEDS');
    assert.match(map.get('sof-mode').textContent,/Обратных посылов нет/);
    map.get('channel').value='bus:01';await map.get('channel').emit('change');
    assert.equal(map.get('processing-tabs').children[5].textContent,'SENDS');
    await map.get('processing-tabs').children[1].emit('click'); // HOME → CONFIG
    const config=map.get('processing-pages').children[1].children[0];
    assert.equal(config.hidden,false);
    await config.children[1].children[3].emit('click'); // Post Fader
    assert.equal(map.get('send-tap').value,'post-fader');
    assert.equal(map.get('send-level').value,'0');
    map.get('channel').value='in:02';await map.get('channel').emit('change');
    await map.get('processing-tabs').children[7].emit('click');
    const fx=map.get('processing-pages').children[7];
    assert.equal(fx.children[0].children.length,8);
    const algorithm=fx.children[1].children[0].children[0];
    algorithm.value='hall';await algorithm.emit('change');
    const output=fx.children[1].children[2];
    output.children[0].children[0].value='fxret:02:L';await output.children[0].children[0].emit('change');
    await output.children[2].emit('click');
    assert.match(fx.children[2].children[0].children[3].title,/2/);
    output.children[0].children[0].value='fxret:01:L';await output.children[0].children[0].emit('change');
    await output.children[2].emit('click');
    await fx.children[4].children[0].emit('click'); // FX return bank, no mix changes
    assert.equal(leftBank[2].attributes['aria-pressed'],'true');
    assert.equal(map.get('sof').attributes['aria-pressed'],'false');
    assert.match(fx.children[0].children[0].textContent,/Hall Reverb/);
    assert.equal(map.get('left-strips').children[8].children[6].textContent,'−∞ dB');
    const lrL=fx.children[2].children[0].children[3],lrR=fx.children[2].children[1].children[3];
    assert.match(lrL.textContent,/ON$/);assert.match(lrR.textContent,/ON$/);
    await lrL.emit('click');
    assert.match(lrL.textContent,/OFF$/);
    assert.equal(map.get('left-strips').children[8].children[4].attributes['aria-pressed'],'false');
    assert.equal(map.get('left-strips').children[8].children[6].textContent,'−∞ dB');
    assert.match(lrR.textContent,/ON$/);
    const fxLink=fx.children[1].children[0].children[1];
    await fxLink.emit('click');assert.match(fxLink.textContent,/ON$/);
    await map.get('processing-tabs').children[0].emit('click'); // HOME
    const channelLink=map.get('processing-pages').children[0].children[1].children[0];
    await channelLink.emit('click');assert.match(channelLink.textContent,/ON$/);
    await leftBank[0].emit('click');
    assert.match(map.get('left-strips').children[0].children[0].textContent,/· L$/);
    assert.match(map.get('left-strips').children[1].children[0].textContent,/· R$/);
    const linkedLevel=map.get('left-strips').children[1].children[6].textContent;
    await rightBank[2].emit('click');
    assert.equal(rightBank[2].attributes['aria-pressed'],'true');
    assert.equal(map.get('right-strips').children[0].children[0].textContent,'Bus 9');
    assert.equal(map.get('left-strips').children[1].children[6].textContent,linkedLevel);
    assert.equal(map.get('sof').disabled,false);
    await map.get('sof').emit('click');assert.equal(map.get('sof').attributes['aria-pressed'],'true');
    await map.get('sof').emit('click');assert.equal(map.get('sof').attributes['aria-pressed'],'false');
    const beforeSolo=map.get('revision').textContent;
    const soloL=map.get('left-strips').children[0].children[7],soloR=map.get('left-strips').children[1].children[7];
    await soloL.emit('click');
    assert.equal(soloL.attributes['aria-pressed'],'true');
    assert.equal(soloR.attributes['aria-pressed'],'true');
    await map.get('right-strips').children[0].children[7].emit('click');
    assert.equal(map.get('clear-solo').textContent,'CLEAR SOLO · 3');
    assert.equal(map.get('revision').textContent,beforeSolo);
    assert.equal(map.get('monitor-solo-indicator').hidden,false);
    await leftBank[1].emit('click');
    assert.equal(soloL.attributes['aria-pressed'],'false');
    assert.equal(map.get('clear-solo').textContent,'CLEAR SOLO · 3');
    await map.get('clear-solo').emit('click');
    await leftBank[0].emit('click');
    assert.equal(soloL.attributes['aria-pressed'],'false');
    assert.equal(soloR.attributes['aria-pressed'],'false');
    assert.equal(map.get('clear-solo').disabled,true);
    assert.equal(map.get('monitor-solo-indicator').hidden,true);
  } finally { if(old===undefined)delete globalThis.document;else globalThis.document=old; }
});

test('APP-002: demo transport never mutates the mixer; starter and undo are explicit',async()=>{
  const {createConsoleStore,createInitialState}=await import('../../src/core/state/index.js');
  const {mountAudioPanel}=await import('../../src/app/audioPanel.js');
  const s=createInitialState();
  s.console.channels['in:01'].parameters['channel.faderDb']=-23;
  s.console.channels['in:01'].parameters['eq.1.gainDb']=5;
  s.console.fx['fx:01'].parameters['fx.algorithm']='hall';
  s.console.fx['fx:01'].parameters['fx.decaySec']=4.5;
  s.console.routing.fxInputRoutes['fx:01']={L:'bus:11',R:'bus:12'};
  s.console.sends['send:in:01>bus:11'].parameters['send.levelDb']=-12;
  s.session.selectedChannelId='in:09';
  s.session.banks.left='aux-usb-fx';
  const store=createConsoleStore({initialState:s}),before=store.getState(),map=new Map();
  const document={
    getElementById(id){if(!map.has(id))map.set(id,new Element(['source-mode','test-port','listen-target'].includes(id)?'select':'div'));return map.get(id);},
    createElement(tag){return new Element(tag);}
  };
  let options={sourceMode:'sine',listenTarget:'main:LR',testPort:'port:local-in:01'},status='idle',volume=.2,starts=0,stops=0;
  const engine={
    configure(patch){options={...options,...patch};return true;},getRoutingOptions(){return {...options};},
    getStatus(){return {status,listeningLevel:volume};},readTelemetry(){return {status,valid:false};},
    start(){starts++;status='running';return Promise.resolve();},stop(){stops++;status='stopped';return Promise.resolve();},
    setListeningLevel(v){volume=v;return true;}
  };
  const old=globalThis.document;globalThis.document=document;
  try{
    mountAudioPanel(store,null,null,{engine,audioSupported:()=>true});
    map.get('listen-target').value='matrix:02';await map.get('listen-target').emit('change');
    map.get('audio-volume').value='37';await map.get('audio-volume').emit('input');
    await map.get('audio-demo').emit('click');await map.get('audio-demo').emit('click');
    assert.strictEqual(store.getState(),before);
    assert.equal(store.getEvents().length,0);
    assert.equal(starts,2);assert.equal(stops,0);
    assert.equal(options.sourceMode,'demo');assert.equal(options.listenTarget,'matrix:02');assert.equal(volume,.37);
    await map.get('audio-stop').emit('click');await map.get('audio-demo').emit('click');
    assert.strictEqual(store.getState(),before);
    await map.get('audio-demo-mix').emit('click');
    const prepared=store.getState();
    assert.notEqual(prepared.console.channels['in:01'].parameters['channel.faderDb'],-23);
    assert.deepEqual(prepared.console.fx,before.console.fx);
    assert.deepEqual(prepared.console.routing,before.console.routing);
    assert.deepEqual(prepared.console.sends,before.console.sends);
    assert.deepEqual(prepared.session,before.session);
    assert.equal(prepared.console.channels['in:01'].parameters['eq.1.gainDb'],5);
    store.dispatch({type:'parameter.set',actor:'user',targetId:'in:01',parameterId:'channel.faderDb',value:-7});
    store.dispatch({type:'parameter.set',actor:'user',targetId:'fx:01',parameterId:'fx.decaySec',value:3});
    await map.get('audio-restore').emit('click');
    assert.equal(store.getState().console.channels['in:01'].parameters['channel.faderDb'],-7);
    assert.equal(store.getState().console.channels['in:02'].parameters['channel.faderDb'],before.console.channels['in:02'].parameters['channel.faderDb']);
    assert.equal(store.getState().console.fx['fx:01'].parameters['fx.decaySec'],3);
    assert.equal(stops,1);assert.equal(options.listenTarget,'matrix:02');assert.equal(volume,.37);
  }finally{if(old===undefined)delete globalThis.document;else globalThis.document=old;}
});
