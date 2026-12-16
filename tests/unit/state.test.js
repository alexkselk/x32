import test from 'node:test';
import assert from 'node:assert/strict';
import { createInitialState, validateState, serializeState, deserializeState, SnapshotError } from '../../src/core/state/index.js';
import { PROFILE, NEG_INF } from '../../src/core/registry/profile.js';
import { PARAMETERS, findParameter, isParameterValue } from '../../src/core/registry/parameters.js';

const countType = (record, type) => Object.values(record).filter((entry) => entry.type === type).length;
const edit = (mutate) => { const s = createInitialState(); mutate(s); return s; };
const reject = (mutate, at) => {
  const s = edit(mutate);
  const result = validateState(s);
  assert.equal(result.ok, false);
  assert.ok(result.errors.some((issue) => issue.path === at), JSON.stringify(result.errors));
  assert.throws(() => serializeState(s), SnapshotError);
};

test('ST-001: full-sized logical inventory, no DCA audio channel', () => {
  const { console: c } = createInitialState();
  for (const [type, count] of [['input',32], ['aux',8], ['fxReturn',8], ['bus',16], ['matrix',6], ['main',2]])
    assert.equal(countType(c.channels, type), count);
  assert.equal(Object.keys(c.channels).length, 72);
  assert.equal(Object.keys(c.dcaGroups).length, 8);
  assert.equal(Object.keys(c.muteGroups).length, 6);
  assert.equal(Object.keys(c.fx).length, 8);
  assert.equal(c.channels['main:LR'].signalChannels, 2);
  assert.equal(c.channels['main:C'].signalChannels, 1);
  assert.equal(c.channels['dca:01'], undefined);
  const ids = [...Object.keys(c.channels), ...Object.keys(c.dcaGroups), ...Object.keys(c.muteGroups), ...Object.keys(c.fx)];
  assert.equal(new Set(ids).size, ids.length);
});
test('ST-002: independent physical source and destination inventories', () => {
  const { console: c } = createInitialState();
  const family = (name) => Object.values(c.ports).filter((p) => p.family === name).length;
  for (const [f,n] of [['local-in',32], ['aux-in',6], ['xlr-out',16], ['aux-out',6], ['usb-playback',2],
    ['aes50-a-in',48], ['aes50-a-out',48], ['aes50-b-in',48], ['aes50-b-out',48],
    ['card-in',32], ['card-out',32], ['p16-out',16], ['aes-ebu-out',2], ['phones',2], ['monitor-out',1]])
    assert.equal(family(f),n);
  assert.equal(Object.keys(c.headAmps).length, 32);
  assert.ok(Object.keys(c.headAmps).every((id) => c.ports[id]?.hasLocalHeadAmp));
});
test('ST-003: mix and matrix pairs are unique and referentially sound', () => {
  const { console: c } = createInitialState();
  assert.equal(Object.keys(c.sends).length, 876);
  const pairs = new Set();
  for (const send of Object.values(c.sends)) {
    assert.ok((send.type==='send'?['input','aux','fxReturn']:['bus','main']).includes(c.channels[send.sourceId]?.type));
    assert.equal(c.channels[send.destinationId].type,send.type==='send'?'bus':'matrix');
    assert.equal(send.parameters['send.levelDb'], NEG_INF);
    pairs.add(send.sourceId + '>' + send.destinationId);
  }
  assert.equal(pairs.size,876);
});
test('ST-004: baseline routing from chapter 13, virtual USB separate from card', () => {
  const { console: c } = createInitialState();
  for (let i=1;i<=32;i++) {
    const n=String(i).padStart(2,'0');
    assert.deepEqual(c.routing.inputSources['in:'+n],{sourceId:'signal:'+n,component:'mono'});
  }
  assert.equal(c.routing.inputSources['aux:07'].sourceId, 'port:usb-playback:01');
  assert.equal(c.routing.inputSources['aux:08'].sourceId, 'port:usb-playback:02');
  assert.deepEqual(c.routing.inputSources['fxret:04:R'],{sourceId:'fx:04',component:'R'});
  for(let i=1;i<=14;i++){
    const n=String(i).padStart(2,'0');
    assert.equal(c.routing.outputAssignments['out:'+n].sourceId,'bus:'+n);
    assert.equal(c.routing.xlrPatch['port:xlr-out:'+n],'out:'+n);
  }
  assert.deepEqual(c.routing.outputAssignments['out:15'],{sourceId:'main:LR',component:'L',tap:'post-fader',delayMs:0,delayEnabled:false});
  assert.deepEqual(c.routing.outputAssignments['out:16'],{sourceId:'main:LR',component:'R',tap:'post-fader',delayMs:0,delayEnabled:false});
  assert.equal(c.routing.xlrPatch['port:xlr-out:15'],'out:15');
  assert.equal(c.routing.xlrPatch['port:xlr-out:16'],'out:16');
  assert.deepEqual(c.routing.fxInputRoutes['fx:04'],{L:'bus:16',R:'bus:16'});
  assert.equal(c.monitoring.sourceId,'main:LR');
});
test('ST-005: reassigning source in a candidate snapshot preserves channel ID and independent HA/trim', () => {
  const s=createInitialState(), c=s.console;
  c.routing.inputSources['in:01']={sourceId:'port:local-in:02',component:'mono'};
  c.headAmps['port:local-in:02'].parameters['headAmp.gainDb']=12;
  c.channels['in:01'].parameters['channel.trimDb']=-3;
  assert.equal(validateState(s).ok,true);
  assert.equal(c.channels['in:01'].id,'in:01');
  assert.equal(c.channels['in:02'].parameters['channel.trimDb'],0);
  assert.equal(c.headAmps['port:local-in:01'].parameters['headAmp.gainDb'],0);
});
test('ST-006: each initial state and each channel has independent nested objects', () => {
  const a=createInitialState(), b=createInitialState();
  a.console.channels['in:01'].parameters['channel.faderDb']=-15;
  a.console.dcaGroups['dca:01'].memberIds.push('in:01');
  assert.equal(a.console.channels['in:02'].parameters['channel.faderDb'],NEG_INF);
  assert.equal(b.console.channels['in:01'].parameters['channel.faderDb'],NEG_INF);
  assert.deepEqual(b.console.dcaGroups['dca:01'].memberIds,[]);
  assert.deepEqual(a.console.dcaGroups['dca:02'].memberIds,[]);
  assert.equal(validateState(a).ok,true);
});
test('ST-007: initial snapshot is valid and explicitly development-only', () => {
  const s=createInitialState();
  assert.deepEqual(validateState(s),{ok:true,errors:[]});
  assert.equal(PROFILE.firmware,null);
  assert.equal(PROFILE.verificationStatus,'development-only');
  assert.equal(s.profileId,PROFILE.id);
  assert.equal(s.console.channels['main:LR'].parameters['channel.faderDb'],NEG_INF);
});
test('ST-008: registry has unique identifiers; scoped parameters and all defaults are valid', () => {
  assert.equal(new Set(PARAMETERS.map((p)=>p.parameterId)).size,PARAMETERS.length);
  for(const p of PARAMETERS){
    assert.equal(isParameterValue(p,p.defaultValue),true,p.parameterId);
    assert.equal(p.verificationStatus,'not-hardware-verified');
  }
  const s=createInitialState();
  assert.equal('channel.trimDb' in s.console.channels['bus:01'].parameters,false);
  assert.equal('headAmp.gainDb' in s.console.channels['in:01'].parameters,false);
  assert.equal(isParameterValue(findParameter('channel.faderDb'),NEG_INF),true);
  assert.equal(isParameterValue(findParameter('channel.trimDb'),NEG_INF),false);
});
test('ST-009: semantic JSON round-trip and explicit representation of negative infinity', () => {
  const s=edit((x)=>{x.console.channels['in:01'].parameters['channel.faderDb']=-6; x.revision=7;});
  const text=serializeState(s);
  assert.match(text,/"-inf"/);
  assert.deepEqual(deserializeState(text),s);
  assert.notEqual(deserializeState(text),s);
});
test('ST-010: selected channel is a processing channel, not DCA', () => {
  assert.equal(validateState(edit(s=>s.session.selectedChannelId='bus:03')).ok,true);
  reject(s=>s.session.selectedChannelId='dca:01','session.selectedChannelId');
});
test('ST-011: independent valid bank selection; stage does not mutate console', () => {
  const s=createInitialState(), baseline=structuredClone(s.console);
  s.session.banks.left='inputs-17-32';
  assert.equal(s.session.banks.right,'dca');
  s.session.banks.right='buses-9-16';
  assert.deepEqual(s.console,baseline);
  assert.equal(validateState(s).ok,true);
  reject(x=>x.session.banks.left='dca','session.banks.left');
});
test('ST-012: reject wrong port direction, invalid ID and invalid stereo component', () => {
  reject(s=>s.console.routing.inputSources['in:01'].sourceId='port:xlr-out:01','console.routing.inputSources.in:01');
  reject(s=>s.console.routing.inputSources['in:01'].sourceId='port:unknown:01','console.routing.inputSources.in:01');
  reject(s=>s.console.routing.outputAssignments['out:15'].component='mono','console.routing.outputAssignments.out:15');
  reject(s=>s.console.routing.xlrPatch['port:xlr-out:01']='out:99','console.routing.xlrPatch.port:xlr-out:01');
});
test('ST-013: reject malformed, incompatible and non-JSON numeric values', () => {
  for(const v of [NaN,Infinity,-Infinity,null,'-3',11,-91,undefined])
    reject(s=>s.console.channels['in:01'].parameters['channel.faderDb']=v,'console.channels.in:01.parameters.channel.faderDb');
  assert.throws(()=>deserializeState('{'),SnapshotError);
  reject(s=>s.schemaVersion=99,'schemaVersion');
  reject(s=>s.profileId='unknown','profileId');
  reject(s=>s.profileVersion=2,'profileVersion');
});
test('ST-014: reject unknown fields, missing entries, illegal changes to identity and runtime', () => {
  reject(s=>s.runtime={meters:[]},'runtime');
  reject(s=>delete s.console.channels['in:32'],'console.channels.in:32');
  reject(s=>s.console.channels['in:01'].id='in:02','console.channels.in:01.id');
  reject(s=>s.console.channels['bus:01'].parameters['channel.trimDb']=0,'console.channels.bus:01.parameters.channel.trimDb');
  reject(s=>s.console.sends['send:in:01>bus:01'].destinationId='dca:01','console.sends.send:in:01>bus:01.destinationId');
});
test('ST-015: invalid or duplicated group/solo targets are rejected, valid overlap accepted', () => {
  reject(s=>s.console.dcaGroups['dca:01'].memberIds=['matrix:01'],'console.dcaGroups.dca:01.memberIds');
  reject(s=>s.console.muteGroups['mute:01'].memberIds=['in:01','in:01'],'console.muteGroups.mute:01.memberIds');
  reject(s=>s.console.dcaGroups['dca:01'].memberIds=Array(1),'console.dcaGroups.dca:01.memberIds');
  reject(s=>s.console.solo.activeChannelIds=['fx:01'],'console.solo.activeChannelIds');
  const s=edit(x=>{
    x.console.dcaGroups['dca:01'].memberIds=['in:01','bus:01'];
    x.console.dcaGroups['dca:02'].memberIds=['in:01'];
    x.console.solo.activeChannelIds=['dca:01','in:01'];
  });
  assert.equal(validateState(s).ok,true);
});
test('ST-016: serialization failure leaves the supplied state unchanged', () => {
  const s=edit(x=>x.console.channels['in:01'].parameters['channel.faderDb']=NaN);
  const before=structuredClone(s);
  assert.throws(()=>serializeState(s),SnapshotError);
  assert.deepEqual(s,before);
  assert.equal(validateState(null).ok,false);
  assert.equal(validateState([]).ok,false);
});
