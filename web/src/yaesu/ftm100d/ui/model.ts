// The FTM-100D in the shared editor: its codec, channel dialog, settings panel and cable.

import {
  groupOf,
  isChanged,
  isEmpty,
  orderChannels,
  readChannels,
  removeChannels,
  restoreChannel,
  restoreChannels,
  setEnabled,
  slotId,
  slotLabel,
  type Channel,
} from '../codec/channel'
import { loadImage, type RadioImage } from '../codec/image'
import {
  hasSettings,
  restoreSettings,
  settingsChanged,
} from '../codec/radioSettings'
import { formatMode, formatPower, formatPrTone, formatSkip, formatSquelch, formatStep } from '../codec/tables'
import { formatDcs, formatTone } from '../../../codec/tones'
import { formatMhz } from '../../../codec/frequency'
import { message, ok } from '../../../codec/result'
import { textOf, tr } from '../../../i18n'
import { FTM100D } from '../../devices'
import { WINDOWS_DRIVER } from '../../serial/cable'
import { RADIO_FILE_NAME, RADIO_TRANSFER_SIZE, readRadio, writeRadio } from '../serial/radio'
import type { ChannelView, RadioModel } from '../../../ui/model'
import { ChannelDialog, Settings, Welcome } from './parts'

const shiftText = (c: Channel): string =>
  c.duplex === 'minus'
    ? `− ${(c.offsetHz / 1_000_000).toFixed(2)}`
    : c.duplex === 'plus'
      ? `+ ${(c.offsetHz / 1_000_000).toFixed(2)}`
      : c.duplex === 'split'
        ? `TX ${formatMhz(c.txHz ?? 0)}`
        : c.duplex === 'simplex'
          ? ''
          : tr('value.code', { code: c.duplexCode })

const TONE_TYPES = new Set([1, 2, 3])
const DCS_TYPES = new Set([4, 7, 9])

/** Squelch type with the tone or code it uses; empty when off. */
const squelchText = (c: Channel): string => {
  const type = textOf(formatSquelch(c.squelchCode))
  const tone = textOf(formatTone(c.toneIndex))
  const dcs = textOf(formatDcs(c.dcsIndex))
  return c.squelchCode === 0
    ? ''
    : TONE_TYPES.has(c.squelchCode)
      ? `${type} ${tone}`
      : DCS_TYPES.has(c.squelchCode)
        ? `${type} ${dcs}`
        : c.squelchCode === 8
          ? `${type} ${tone} / ${dcs}`
          : c.squelchCode === 5
            ? `${type} ${textOf(formatPrTone(c.prToneCode))}`
            : type
}

export const viewOf = (c: Channel): ChannelView => ({
  slot: c.slot,
  used: c.used,
  empty: isEmpty(c),
  name: c.name,
  rxHz: c.rxHz,
  shift: shiftText(c),
  squelch: squelchText(c),
  power: textOf(formatPower(c.powerCode)).split(' ')[0] ?? '',
  skip: c.skipCode === 0 ? '' : textOf(formatSkip(c.skipCode)),
  step: textOf(formatStep(c.stepCode)),
  mode: textOf(formatMode(c.modeCode)),
})

export const ftm100d: RadioModel<RadioImage> = {
  device: FTM100D,
  accept: '.dat',
  load: loadImage,
  loadedNotice: (image) => tr(`yaesu/ftm100d:file.${image.layout.kind}`, { file: image.fileName }),
  Welcome,
  saveFormats: [
    {
      label: '.dat',
      title: 'yaesu/ftm100d:file.title',
      blocked: (image) => (image.fromRadio ? tr('yaesu/ftm100d:file.blocked') : null),
      file: (image) => ({ name: image.fileName, bytes: image.bytes }),
    },
  ],
  exportedNotice: (name, what) =>
    tr('yaesu/ftm100d:file.saved', { file: name, changes: what }),

  tabs: () => [
    { id: 'A', label: message('yaesu/ftm100d:tab.A') },
    { id: 'B', label: message('yaesu/ftm100d:tab.B') },
  ],
  tabOf: (slot) => slotId(slot).bank,
  slotLabel,
  channels: (image) => readChannels(image).map(viewOf),
  isChanged,
  setEnabled,
  restoreChannel,
  arrange: { groupOf, order: orderChannels, remove: removeChannels, restore: restoreChannels },
  ChannelDialog,

  panels: [
    {
      id: 'settings',
      label: 'editor.radioSettings',
      missing: (image) =>
        hasSettings(image)
          ? null
          : tr('yaesu/ftm100d:file.noSettings'),
      changed: settingsChanged,
      restore: restoreSettings,
      Panel: Settings,
    },
  ],

  cable: {
    transferSize: RADIO_TRANSFER_SIZE,
    read: readRadio,
    write: (port, image, options) => writeRadio(port, image.bytes, options),
    fromRadio: (bytes) => {
      const r = loadImage(RADIO_FILE_NAME, bytes)
      return r.ok ? ok({ ...r.value, fromRadio: true }) : r
    },
    readNotice:
      'yaesu/ftm100d:file.read',
    writeBlocked: (image) =>
      image.layout.kind === 'full' ? null : tr('yaesu/ftm100d:file.writeBlocked'),
    // The steps follow the manual (Setup menu, 13 RST/CLONE → 7 CLONE) and were checked on an
    // FTM-100D: when reading, the page waits first; when writing, the radio waits first.
    guide: {
      windowsDriver: WINDOWS_DRIVER,
      connect: 'yaesu/ftm100d:guide.connect',
      prepare: 'yaesu/ftm100d:guide.prepare',
      startRead: 'yaesu/ftm100d:guide.startRead',
      startWrite: 'yaesu/ftm100d:guide.startWrite',
      writeWarning:
        'yaesu/ftm100d:guide.writeWarning',
    },
  },
}
