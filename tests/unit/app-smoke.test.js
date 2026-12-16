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
  const selects=new Set(['source-mode','channel','left-bank','right-bank','control','test-port','listen-target','route-kind','route-target','route-source','route-tap','send-source','send-bus','send-tap']);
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
    map.get('left-bank').value='inputs-17-32';
    await map.get('left-bank').emit('change');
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
    map.get('sof').checked=true;await map.get('sof').emit('change');
    slider.value='570';await slider.emit('input');assert.equal(first.children[6].textContent,'-10 dB');
    map.get('send-source').value='in:17';await map.get('send-source').emit('change');
    assert.equal(map.get('send-level').value,'-10');
    await first.children[3].emit('click');assert.equal(map.get('send-mute').checked,true);
    assert.equal(map.get('revision').textContent,'18');
    await slider.emit('pointerdown');map.get('left-bank').value='inputs-1-16';await map.get('left-bank').emit('change');
    const rev=map.get('revision').textContent;
    slider.value='790';await slider.emit('input');slider.value='570';await slider.emit('input');
    assert.equal(map.get('revision').textContent,rev); // stale gesture cannot change a newly bound send
    await slider.emit('pointerup');slider.value='790';await slider.emit('input');
    assert.equal(map.get('revision').textContent,String(Number(rev)+1));
    map.get('send-source').value='in:01';await map.get('send-source').emit('change');
    assert.equal(map.get('send-level').value,'0');
    map.get('channel').value='matrix:01';await map.get('channel').emit('change');
    assert.equal(map.get('processing-tabs').children[4].textContent,'FEEDS');
    assert.match(map.get('sof-mode').textContent,/Обратных посылов нет/);
    map.get('channel').value='bus:01';await map.get('channel').emit('change');
    assert.equal(map.get('processing-tabs').children[4].textContent,'SENDS');
    map.get('channel').value='in:02';await map.get('channel').emit('change');
    await map.get('processing-tabs').children[6].emit('click');
    const fx=map.get('processing-pages').children[6];
    assert.equal(fx.children[0].children.length,8);
    await fx.children[4].children[0].emit('click'); // prepare FX example
    assert.equal(map.get('left-bank').value,'aux-usb-fx');
    assert.match(fx.children[0].children[0].textContent,/Hall Reverb/);
    assert.equal(map.get('left-strips').children[8].children[6].textContent,'-8 dB');


  } finally { if(old===undefined)delete globalThis.document;else globalThis.document=old; }
});
