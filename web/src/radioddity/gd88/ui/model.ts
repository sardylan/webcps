// The GD-88 in the shared editor: its codec, channel dialog and cable. Each zone is a tab. The page only
// reads this radio: writing was not checked on one.

import { formatMhz } from '../../../codec/frequency'
import { unknownCode } from '../../../codec/result'
import { textOf, tr } from '../../../i18n'
import type { ChannelView, RadioModel } from '../../../ui/model'
import { GD88 } from '../../devices'
import { isChanged, readChannels, restoreChannel, type Channel, type Tone } from '../codec/channel'
import { readContacts } from '../codec/contact'
import { loadImage, PAGE_SIZE, type Gd88Image } from '../codec/image'
import { DCS, TONES_HZ } from '../codec/tables'
import { readZones } from '../codec/zone'
import { readRadio } from '../serial/radio'
import { ChannelDialog, Welcome } from './parts'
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
