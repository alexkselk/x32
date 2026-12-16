import { PROFILE, SCHEMA_VERSION } from '../registry/profile.js';
import {
  CHANNELS, DCA_GROUPS, FX_SLOTS, MUTE_GROUPS, PORTS, LOCAL_HEAD_AMPS, SENDS, SOURCES,
  ANALOG_OUT_IDS, pad, BANKS,
} from '../registry/entities.js';
import { makeParameters } from '../registry/parameters.js';

export const toRecord = (items, create = (item) => ({ ...item })) =>
  Object.fromEntries(items.map((item) => [item.id, create(item)]));
const entity = (descriptor) => ({ ...descriptor, parameters: makeParameters(descriptor.type) });

/** Plain serializable data; independently allocated each time. */
export function createInitialState() {
  const inputSources = {};
  for (const source of SOURCES) {
    const [, n, component] = source.id.split(':');
    if (source.type === 'input') inputSources[source.id] = { sourceId: `port:local-in:${n}`, component: 'mono' };
    else if (source.type === 'aux') {
      const i = Number(n);
      inputSources[source.id] = {
        sourceId: i <= 6 ? `port:aux-in:${n}` : `port:usb-playback:${pad(i - 6)}`,
        component: 'mono',
      };
    } else inputSources[source.id] = { sourceId: `fx:${n}`, component };
  }

  const outputAssignments = Object.fromEntries(ANALOG_OUT_IDS.map((id, i) => [
    id,
    { sourceId: i < 14 ? `bus:${pad(i + 1)}` : 'main:LR', component: i < 14 ? 'mono' : i === 14 ? 'L' : 'R' },
  ]));
  const xlrPatch = Object.fromEntries(ANALOG_OUT_IDS.map((id, i) => [`port:xlr-out:${pad(i + 1)}`, id]));

  return {
    schemaVersion: SCHEMA_VERSION, profileId: PROFILE.id, profileVersion: PROFILE.version, revision: 0,
    console: {
      channels: toRecord(CHANNELS, entity),
      ports: toRecord(PORTS),
      headAmps: toRecord(LOCAL_HEAD_AMPS, entity),
      sends: toRecord(SENDS, entity),
      dcaGroups: toRecord(DCA_GROUPS, (item) => ({ ...entity(item), memberIds: [] })),
      muteGroups: toRecord(MUTE_GROUPS, (item) => ({ ...entity(item), memberIds: [] })),
      fx: toRecord(FX_SLOTS),
      routing: {
        inputSources, outputAssignments, xlrPatch,
        fxInputRoutes: Object.fromEntries([1, 2, 3, 4].map((i) => [`fx:${pad(i)}`, `bus:${pad(i + 12)}`])),
      },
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
