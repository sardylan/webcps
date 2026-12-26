// The GD-88 in the shared editor: its codec, channel dialog and cable. The channels of all the zones share a tab,
// and the others are its settings and lists. The page only reads this radio: writing was not checked on one.

import type { ComponentType } from 'react'
import { formatMhz } from '../../../codec/frequency'
import { unknownCode } from '../../../codec/result'
import { textOf, tr } from '../../../i18n'
import type { ChannelView, PanelTab, RadioModel, SettingsPanelProps } from '../../../ui/model'
import { GD88 } from '../../devices'
import { isChanged, readChannels, restoreChannel, type Channel, type Tone } from '../codec/channel'
import { contactsChanged, readContacts, restoreContacts } from '../codec/contact'
import { loadImage, PAGE_SIZE, type Gd88Image } from '../codec/image'
import { listsChanged, restoreLists, RX_GROUPS, SCAN_LISTS, type ListKind } from '../codec/lists'
import { restoreSettings, settingsChanged, type SettingsTab } from '../codec/settings'
import { DCS, TONES_HZ } from '../codec/tables'
import { readZones } from '../codec/zone'
import { readRadio } from '../serial/radio'
import { Aprs, Buttons, ChannelDialog, Contacts, Device, Dmr, Menu, Other, Radio, RxGroups, ScanLists, Welcome } from './parts'
import { placeOf, slotOf } from './slots'

const FILE_NAME = 'GD88-radio.bin'
/** The size of a radio with few channels, until the radio tells its own. */
const USUAL_SIZE = 57 * PAGE_SIZE

const toneText = ({ kind, index }: Tone): string => {
  if (kind === 'off') return ''
  const hz = TONES_HZ[index]
  const code = DCS[index]
  return kind === 'ctcss'
    ? hz === undefined ? textOf(unknownCode(index)) : `${hz.toFixed(1)} Hz`
    : code === undefined ? textOf(unknownCode(index)) : (kind === 'dcs' ? `D${code}N` : `D${code}I`)
}

const analogSquelch = ({ rxTone, txTone }: Channel): string => {
  const [rx, tx] = [toneText(rxTone), toneText(txTone)]
  return rx === tx ? rx : [rx && `RX ${rx}`, tx && `TX ${tx}`].filter(Boolean).join(' / ')
}

const shiftText = ({ rxHz, txHz, rxOnly }: Channel): string => {
  const shift = txHz - rxHz
  return rxOnly
    ? tr('radioddity/gd88:channel.rxOnly')
    : shift === 0
      ? ''
      : Math.abs(shift) < 100_000_000
        ? `${shift < 0 ? '−' : '+'} ${(Math.abs(shift) / 1_000_000).toFixed(3)}`
        : `TX ${formatMhz(txHz)}`
}

/** `contacts` holds the names of the contacts, by their number. */
export const viewOf = (c: Channel, slot: number, contacts: ReadonlyMap<number, string>): ChannelView => {
  const analog = c.wide ? 'FM' : 'NFM'
  const digital = `CC${c.rxColorCode}${c.doubleSlot ? ` TS${c.txSlot}` : ''} ${contacts.get(c.contactId) ?? ''}`.trim()
  return {
    slot,
    // A channel exists or not: it cannot be switched off.
    used: true,
    fixed: true,
    name: c.name,
    rxHz: c.rxHz,
    shift: shiftText(c),
    squelch: [c.type === 'digital' ? '' : analogSquelch(c), c.type === 'analog' ? '' : digital].filter(Boolean).join(' · '),
    power: tr(`radioddity/gd88:power.${c.highPower ? 'high' : 'low'}`),
    skip: '',
    step: '',
    mode: c.type === 'analog' ? analog : c.type === 'digital' ? 'DMR' : `${analog} + DMR`,
  }
}

const settingsTab = (tab: SettingsTab, Panel: ComponentType<SettingsPanelProps<Gd88Image>>): PanelTab<Gd88Image> => ({
  id: tab,
  label: `radioddity/gd88:tab.${tab}`,
  changed: (a, b) => settingsChanged(a, b, tab),
  restore: (image, source) => restoreSettings(image, source, tab),
  Panel,
})

const listsTab = (id: 'rxGroups' | 'scanLists', kind: ListKind, Panel: ComponentType<SettingsPanelProps<Gd88Image>>): PanelTab<Gd88Image> => ({
  id,
  label: `radioddity/gd88:tab.${id}`,
  changed: (a, b) => listsChanged(a, b, kind),
  restore: (image, source) => restoreLists(image, source, kind),
  Panel,
})

export const gd88: RadioModel<Gd88Image> = {
  device: GD88,
  accept: '.bin',
  load: loadImage,
  loadedNotice: (image) => tr('radioddity/gd88:file.loaded', { file: image.fileName }),
  Welcome,
  saveFormats: [
    {
      label: '.bin',
      title: 'radioddity/gd88:file.binTitle',
      blocked: () => null,
      file: (image) => ({ name: image.fileName, bytes: image.bytes }),
    },
  ],
  exportedNotice: (name, what) => tr('radioddity/gd88:file.saved', { file: name, changes: what }),

  groupedTabs: { label: 'radioddity/gd88:tab.channels', group: 'radioddity/gd88:tab.zone' },
  tabs: (image) => readZones(image).map((zone) => ({ id: `zone-${zone.index + 1}`, label: zone.name })),
  tabOf: (slot) => `zone-${placeOf(slot).zone + 1}`,
  slotLabel: (slot) => `${placeOf(slot).zone + 1}-${placeOf(slot).index + 1}`,
  channels: (image) => {
    const contacts = new Map(readContacts(image).map((c) => [c.id, c.name]))
    return readZones(image).flatMap((zone) => readChannels(image, zone.index).map((c, i) => viewOf(c, slotOf(zone.index, i), contacts)))
  },
  isChanged: (a, b, slot) => isChanged(a, b, placeOf(slot).zone, placeOf(slot).index),
  setEnabled: (image) => image,
  restoreChannel: (image, source, slot) => restoreChannel(image, source, placeOf(slot).zone, placeOf(slot).index),
  ChannelDialog,

  panels: [
    settingsTab('device', Device),
    settingsTab('radio', Radio),
    settingsTab('menu', Menu),
    settingsTab('other', Other),
    settingsTab('dmr', Dmr),
    settingsTab('aprs', Aprs),
    settingsTab('buttons', Buttons),
    { id: 'contacts', label: 'radioddity/gd88:tab.contacts', changed: contactsChanged, restore: restoreContacts, Panel: Contacts },
    listsTab('rxGroups', RX_GROUPS, RxGroups),
    listsTab('scanLists', SCAN_LISTS, ScanLists),
  ],

  cable: {
    transferSize: USUAL_SIZE,
    read: readRadio,
    fromRadio: (bytes) => loadImage(FILE_NAME, bytes),
    readNotice: 'radioddity/gd88:file.read',
    writeBlocked: () => null,
    guide: {
      windowsDriver: 'radioddity:windowsDriver',
      connect: 'radioddity/gd88:guide.connect',
      prepare: 'radioddity/gd88:guide.prepare',
      startRead: 'radioddity/gd88:guide.startRead',
    },
  },
}
