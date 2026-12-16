import test from 'node:test';
import assert from 'node:assert/strict';

// Minimal DOM contract stub, NOT a real browser/E2E test.
class Element {
  constructor(tag='div') { this.tag=tag;this.children=[];this.value='';this.textContent='';this.dataset={};this.handlers={};this.attributes={};this.disabled=false;this.checked=false; }
  append(...children) { for(const child of children){if(this.tag==='select'&&this.children.length===0)this.value=child.value;this.children.push(child);} }
  replaceChildren(...children){this.children=[];this.append(...children);}
  setAttribute(name,value){this.attributes[name]=value;}
  addEventListener(name,fn){(this.handlers[name]??=[]).push(fn);}
  focus(){}
  async emit(event){for(const fn of this.handlers[event]??[])await fn({preventDefault(){}});}
}
test('APP-001: diagnostic module wiring uses actual store and displays command revisions',async()=>{
  const selects=new Set(['channel','left-bank','right-bank','control']);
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
    assert.equal(map.get('send-count').textContent,'768');
    assert.equal(map.get('left-strips').children.length,16);
    assert.equal(map.get('right-strips').children.length,8);
    map.get('value').value='-7';
    await map.get('command-form').emit('submit');
    assert.equal(map.get('revision').textContent,'1');
    assert.equal(map.get('left-strips').children[0].children[0].textContent,'-7');
    map.get('left-bank').value='inputs-17-32';
    await map.get('left-bank').emit('change');
    assert.equal(map.get('revision').textContent,'2');
    assert.equal(map.get('left-strips').children[0].textContent,'in:17');
    assert.equal(map.get('events').children[0].children[1].textContent,'bank.select');
    assert.equal(map.get('audio-start').disabled,true); // no native AudioContext in Node
    assert.equal(map.get('audio-state').textContent,'Не запущен');
    await map.get('audio-prepare').emit('click');
    assert.equal(map.get('revision').textContent,'5');
    assert.equal(map.get('value').value,'0');
    assert.equal(map.get('reading-main').textContent,'Нет измерения');
  } finally { if(old===undefined)delete globalThis.document;else globalThis.document=old; }
});
