import { initialRouting } from '../routing/model.js';
import { PROFILE, SCHEMA_VERSION } from '../registry/profile.js';
import {
  CHANNELS, DCA_GROUPS, FX_SLOTS, MUTE_GROUPS, PORTS, LOCAL_HEAD_AMPS, SENDS, BANKS,
} from '../registry/entities.js';
import { makeParameters } from '../registry/parameters.js';

export const toRecord = (items, create = (item) => ({ ...item })) =>
  Object.fromEntries(items.map((item) => [item.id, create(item)]));
const entity = (descriptor) => ({ ...descriptor, parameters: makeParameters(descriptor.type) });
function channelEntity(descriptor){
  const ch=entity(descriptor);
  if(ch.type==='fxReturn'){
    // A fresh teaching mixer has stereo FX returns connected to Main LR.
    // The faders remain at -inf; imported explicit assignments are untouched.
    ch.parameters['channel.mainAssign']=true;
    ch.parameters['channel.pan']=ch.id.endsWith(':L')?-1:1;
  }
  return ch;
}

/** Plain serializable data; independently allocated each time. */
export function createInitialState() {
  return {
    schemaVersion: SCHEMA_VERSION, profileId: PROFILE.id, profileVersion: PROFILE.version, revision: 0,
    console: {
      channels: toRecord(CHANNELS, channelEntity),
      ports: toRecord(PORTS),
      headAmps: toRecord(LOCAL_HEAD_AMPS, entity),
      sends: toRecord(SENDS, entity),
      dcaGroups: toRecord(DCA_GROUPS, (item) => ({ ...entity(item), memberIds: [] })),
      muteGroups: toRecord(MUTE_GROUPS, (item) => ({ ...entity(item), memberIds: [] })),
      fx: toRecord(FX_SLOTS, (slot) => slot.id <= "fx:04" ? entity(slot) : {...slot}),
      routing: initialRouting(),
      monitoring: { sourceId: 'main:LR' },
      solo: { activeChannelIds: [] },
    },
    session: {
      selectedChannelId: 'in:01',
      banks: { left: BANKS.left[0], right: BANKS.right[0] },
      sof: { active: false, indicatorMode: 'blink' },
      screen: { page: 'HOME', layer: 1 },
    },
    management: {},
    manifest: [],
  };
}
