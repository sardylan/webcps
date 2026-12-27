// The AT-D878UVII Plus in the shared editor: its codec, tabs and cable.

import { tr } from '../../../i18n'
import { message } from '../../../codec/result'
import type { PanelTab, RadioModel, TextKey } from '../../../ui/model'
import { D878UVII } from '../../devices'
import { clearChannels, isBlank, isChanged, readChannel, restoreChannel, setChannelUsed } from '../codec/channel'
import { RADIO_ID_KIND, TALK_GROUP_KIND } from '../codec/entries'
import { areasChanged, copyAreas, loadImage, type Area, type D878Image } from '../codec/image'
import { GROUP_KIND, ROAMING_KIND, SCAN_KIND, ZONE_KIND } from '../codec/members'
import { MESSAGE_AREAS } from '../codec/messages'
import { forgetRadioIdOrder } from '../codec/radioIdOrder'
import { dropLost, referredTo } from '../codec/references'
import { ROAMING_CHANNEL_AREAS } from '../codec/roaming'
import { APRS_FILTERS, areasOf, ENCRYPTION_TABLES, FM_STATIONS, HOT_KEY_TABLES, ROAMING_TABLES, SIGNALLING_TABLES } from '../codec/rowTables'
import { SETTINGS_AREAS } from '../codec/settings'
import { CHANNELS, isUsed, readNames, TALK_GROUPS } from '../codec/tables'
import { MOST_BYTES } from '../codec/used'
import { readRadio } from '../serial/radio'
import { AprsFilters, ChannelDialog, Encryption, FmStations, HotKeys, Lists, Messages, RadioIds, Roaming, Settings, Signalling, TalkGroups, Welcome, Zones } from './parts'
import { emptyView, viewOf } from './view'

const FILE_NAME = 'D878UVII-radio.bin'
const CHANNELS_TAB = 'channels'

const panel = (id: string, label: TextKey, areas: readonly Area[], Panel: PanelTab<D878Image>['Panel']): PanelTab<D878Image> => ({
  id,
  label,
  changed: (loaded, image) => areasChanged(loaded, image, areas),
  restore: (image, loaded) => dropLost(copyAreas(image, loaded, areas)),
  Panel,
})

export const d878uvii: RadioModel<D878Image> = {
  device: D878UVII,
  accept: '.bin',
  // They are large, so each is read on its own.
  links: [
    { label: 'ids.link', title: 'ids.linkTitle', path: 'd878uvii-ids' },
    { label: 'anytone/d878uvii:pictures.link', title: 'anytone/d878uvii:pictures.linkTitle', path: 'd878uvii-pictures' },
  ],
  load: loadImage,
  loadedNotice: (image) => tr('anytone/d878uvii:file.loaded', { file: image.fileName }),
  Welcome,
  saveFormats: [
    {
      label: '.bin',
      title: 'anytone/d878uvii:file.binTitle',
      blocked: () => null,
      file: (image) => ({ name: image.fileName, bytes: image.bytes }),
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
    const listed = referredTo(image, CHANNELS)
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
  isChanged,
  setEnabled: setChannelUsed,
  clearChannels: { text: 'anytone/d878uvii:channel.clearText', clear: (image) => dropLost(clearChannels(image)) },
  restoreChannel: (image, loaded, slot) => dropLost(restoreChannel(image, loaded, slot)),
  ChannelDialog,

  // What a channel refers to comes before the channels.
  panels: [
    {
      ...panel('radio-ids', 'anytone/d878uvii:tab.radioIds', RADIO_ID_KIND.areas, RadioIds),
      restore: (image, loaded) => dropLost(copyAreas(forgetRadioIdOrder(image), loaded, RADIO_ID_KIND.areas)),
    },
    panel('settings', 'anytone/d878uvii:tab.settings', SETTINGS_AREAS, Settings),
    panel('contacts', 'anytone/d878uvii:tab.talkGroups', TALK_GROUP_KIND.areas, TalkGroups),
    panel('lists', 'anytone/d878uvii:tab.lists', [...GROUP_KIND.areas, ...SCAN_KIND.areas], Lists),
    panel('messages', 'anytone/d878uvii:tab.messages', MESSAGE_AREAS, Messages),
    panel('hot-keys', 'anytone/d878uvii:tab.hotKeys', areasOf(HOT_KEY_TABLES), HotKeys),
    panel('encryption', 'anytone/d878uvii:tab.encryption', areasOf(ENCRYPTION_TABLES), Encryption),
    panel('aprs-filters', 'anytone/d878uvii:tab.aprsFilters', APRS_FILTERS.areas, AprsFilters),
    panel('signalling', 'anytone/d878uvii:tab.signalling', areasOf(SIGNALLING_TABLES), Signalling),
    panel('fm', 'anytone/d878uvii:tab.fm', FM_STATIONS.areas, FmStations),
    panel('roaming', 'anytone/d878uvii:tab.roaming', [...ROAMING_CHANNEL_AREAS, ...ROAMING_KIND.areas, ...areasOf(ROAMING_TABLES)], Roaming),
    panel('zones', 'anytone/d878uvii:tab.zones', ZONE_KIND.areas, Zones),
  ],

  // Writing is not here until reading has been used on real radios: a wrong write can erase the memory.
  cable: {
    transferSize: MOST_BYTES,
    read: readRadio,
    fromRadio: (bytes) => loadImage(FILE_NAME, bytes),
    readNotice: 'anytone/d878uvii:file.read',
    writeBlocked: () => null,
    guide: {
      windowsDriver: 'anytone:windowsDriver',
      connect: 'anytone/d878uvii:guide.connect',
      prepare: 'anytone/d878uvii:guide.prepare',
      startRead: 'anytone/d878uvii:guide.startRead',
      readNote: 'anytone/d878uvii:guide.readNote',
    },
  },
}
