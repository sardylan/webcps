// The AT-D878UVII Plus in the shared editor: its codec, tabs and cable.

import { textOf, tr } from '../../../i18n'
import { message } from '../../../codec/result'
import type { PanelTab, RadioModel, TextKey } from '../../../ui/model'
import { D878UVII } from '../../devices'
import {
  CHANNEL_ITEMS,
  GROUP_ITEMS,
  isChannelChanged,
  isPartChanged,
  MESSAGE_ITEMS,
  orderItems,
  RADIO_ID_ITEMS,
  removeItems,
  restoreChannel,
  restoreItems,
  ROAMING_CHANNEL_ITEMS,
  ROAMING_ZONE_ITEMS,
  rowItems,
  SCAN_ITEMS,
  TALK_GROUP_ITEMS,
  ZONE_ITEMS,
  type ItemKind,
} from '../codec/arrange'
import { isBlank, readChannel, setChannelUsed } from '../codec/channel'
import { loadImage, type D878Image } from '../codec/image'
import { isRdt, loadRdt, saveRdt } from '../codec/rdt'
import { channelsReferredTo } from '../codec/references'
import { APRS_FILTERS, ENCRYPTION_TABLES, FM_STATIONS, HOT_KEY_TABLES, ROAMING_TABLES, SIGNALLING_TABLES } from '../codec/rowTables'
import { SETTINGS_AREAS } from '../codec/settings'
import { CHANNELS, isUsed, readNames, TALK_GROUPS } from '../codec/tables'
import { MOST_BYTES, notWritable } from '../codec/used'
import { readRadio, writeRadio } from '../serial/radio'
import { AprsFilters, ChannelDialog, Encryption, FmStations, HotKeys, Lists, Messages, RadioIds, Roaming, Settings, Signalling, TalkGroups, Welcome, Zones } from './parts'
import { emptyView, viewOf } from './view'

const FILE_NAME = 'D878UVII-radio.bin'
const withExtension = (image: D878Image, extension: string): string => `${image.fileName.replace(/\.(bin|rdt)$/i, '')}.${extension}`
const CHANNELS_TAB = 'channels'

const panel = (id: string, label: TextKey, kinds: readonly ItemKind[], Panel: PanelTab<D878Image>['Panel'], areas = kinds.flatMap((kind) => [...kind.areas])): PanelTab<D878Image> => ({
  id,
  label,
  changed: (loaded, image) => isPartChanged(loaded, image, areas),
  restore: (image, loaded) => restoreItems(image, loaded, kinds, areas),
  Panel,
})

export const d878uvii: RadioModel<D878Image> = {
  device: D878UVII,
  accept: '.bin,.rdt',
  // They are large, so each is read on its own.
  links: [
    { label: 'ids.link', title: 'ids.linkTitle', path: 'd878uvii-ids' },
    { label: 'anytone/d878uvii:pictures.link', title: 'anytone/d878uvii:pictures.linkTitle', path: 'd878uvii-pictures' },
  ],
  load: (fileName, bytes) => (isRdt(bytes) ? loadRdt(fileName, bytes) : loadImage(fileName, bytes)),
  loadedNotice: (image) => tr('anytone/d878uvii:file.loaded', { file: image.fileName }),
  Welcome,
  saveFormats: [
    {
      label: '.bin',
      title: 'anytone/d878uvii:file.binTitle',
      blocked: () => null,
      file: (image) => ({ name: withExtension(image, 'bin'), bytes: image.bytes }),
    },
    {
      label: '.rdt',
      title: 'anytone/d878uvii:file.rdtTitle',
      blocked: () => null,
      file: (image) => ({ name: withExtension(image, 'rdt'), bytes: saveRdt(image) }),
    },
  ],
  exportedNotice: (name, what) => tr('anytone/d878uvii:file.saved', { file: name, changes: what }),

  tabs: () => [{ id: CHANNELS_TAB, label: message('anytone/d878uvii:tab.channels') }],
  // The zones come last, after the channels.
  panelsBefore: 11,
  tabOf: () => CHANNELS_TAB,
  slotLabel: (slot) => String(slot + 1),
  // The channels that hold something, and the first place where a new one can go: 4,000 rows would be slow.
  channels: (image) => {
    const talkGroups = readNames(image, TALK_GROUPS)
    const listed = channelsReferredTo(image)
    const places = Array.from({ length: CHANNELS.count }, (_, slot) => slot)
    const filled = places.filter((slot) => isUsed(image, CHANNELS, slot) || !isBlank(image, slot))
    const views = filled.map((slot) => {
      const used = isUsed(image, CHANNELS, slot)
      return viewOf(readChannel(image, slot), slot, used, used && listed.has(slot), talkGroups)
    })
    const held = new Set(filled)
    const free = places.find((slot) => !held.has(slot))
    return free === undefined ? views : [...views, emptyView(free)].sort((a, b) => a.slot - b.slot)
  },
  isChanged: isChannelChanged,
  // One that something refers to stays on, as in the list.
  setEnabled: (image, slot, enabled) => (!enabled && channelsReferredTo(image).has(slot) ? image : setChannelUsed(image, slot, enabled)),
  restoreChannel,
  arrange: {
    groupOf: () => CHANNELS_TAB,
    order: (image, slots, from) => orderItems(image, CHANNEL_ITEMS, slots, from),
    remove: (image, slots) => removeItems(image, CHANNEL_ITEMS, slots),
    restore: (image, loaded) => restoreItems(image, loaded, [CHANNEL_ITEMS]),
    removeText: 'anytone/d878uvii:gone.channels',
    clearText: 'anytone/d878uvii:gone.channels',
  },
  ChannelDialog,

  // What a channel refers to comes before the channels.
  panels: [
    panel('radio-ids', 'anytone/d878uvii:tab.radioIds', [RADIO_ID_ITEMS], RadioIds),
    panel('settings', 'anytone/d878uvii:tab.settings', [], Settings, [...SETTINGS_AREAS]),
    panel('contacts', 'anytone/d878uvii:tab.talkGroups', [TALK_GROUP_ITEMS], TalkGroups),
    panel('lists', 'anytone/d878uvii:tab.lists', [GROUP_ITEMS, SCAN_ITEMS], Lists),
    panel('messages', 'anytone/d878uvii:tab.messages', [MESSAGE_ITEMS], Messages),
    panel('hot-keys', 'anytone/d878uvii:tab.hotKeys', HOT_KEY_TABLES.map(rowItems), HotKeys),
    panel('encryption', 'anytone/d878uvii:tab.encryption', ENCRYPTION_TABLES.map(rowItems), Encryption),
    panel('aprs-filters', 'anytone/d878uvii:tab.aprsFilters', [rowItems(APRS_FILTERS)], AprsFilters),
    panel('signalling', 'anytone/d878uvii:tab.signalling', SIGNALLING_TABLES.map(rowItems), Signalling),
    panel('fm', 'anytone/d878uvii:tab.fm', [rowItems(FM_STATIONS)], FmStations),
    panel('roaming', 'anytone/d878uvii:tab.roaming', [ROAMING_CHANNEL_ITEMS, ROAMING_ZONE_ITEMS, ...ROAMING_TABLES.map(rowItems)], Roaming),
    panel('zones', 'anytone/d878uvii:tab.zones', [ZONE_ITEMS], Zones),
  ],

  cable: {
    transferSize: MOST_BYTES,
    read: readRadio,
    write: writeRadio,
    fromRadio: (bytes) => loadImage(FILE_NAME, bytes),
    readNotice: 'anytone/d878uvii:file.read',
    writeBlocked: (image) => {
      const why = notWritable(image)
      return why && textOf(why)
    },
    guide: {
      windowsDriver: 'anytone:windowsDriver',
      connect: 'anytone/d878uvii:guide.connect',
      prepare: 'anytone/d878uvii:guide.prepare',
      startRead: 'anytone/d878uvii:guide.startRead',
      startWrite: 'anytone/d878uvii:guide.startWrite',
      readNote: 'anytone/d878uvii:guide.readNote',
      writeWarning: 'anytone/d878uvii:guide.writeWarning',
      writeStopped: 'anytone/d878uvii:guide.writeStopped',
    },
  },
}
