// The FTM-100D in the shared editor: its codec, channel dialog, settings panel and cable.

import {
  isChanged,
  readChannels,
  restoreChannel,
  setEnabled,
  slotId,
  slotLabel,
  SLOT_COUNT,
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
import { ok } from '../../../codec/result'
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
          : `code ${c.duplexCode}`

const TONE_TYPES = new Set([1, 2, 3])
const DCS_TYPES = new Set([4, 7, 9])

/** Squelch type with the tone or code it uses; empty when off. */
const squelchText = (c: Channel): string =>
  c.squelchCode === 0
    ? ''
    : TONE_TYPES.has(c.squelchCode)
      ? `${formatSquelch(c.squelchCode)} ${formatTone(c.toneIndex)}`
      : DCS_TYPES.has(c.squelchCode)
        ? `${formatSquelch(c.squelchCode)} ${formatDcs(c.dcsIndex)}`
        : c.squelchCode === 8
          ? `Tone DCS ${formatTone(c.toneIndex)} / ${formatDcs(c.dcsIndex)}`
          : c.squelchCode === 5
            ? `${formatSquelch(c.squelchCode)} ${formatPrTone(c.prToneCode)}`
            : formatSquelch(c.squelchCode)

export const viewOf = (c: Channel): ChannelView => ({
  slot: c.slot,
  used: c.used,
  name: c.name,
  rxHz: c.rxHz,
  shift: shiftText(c),
  squelch: squelchText(c),
  power: formatPower(c.powerCode).split(' ')[0] ?? '',
  skip: c.skipCode === 0 ? '' : formatSkip(c.skipCode),
  step: formatStep(c.stepCode),
  mode: formatMode(c.modeCode),
})

export const ftm100d: RadioModel<RadioImage> = {
  device: FTM100D,
  accept: '.dat',
  load: loadImage,
  loadedNotice: (image) => `${image.fileName} loaded (${image.layout.kind === 'full' ? 'full backup' : 'memory backup'}).`,
  Welcome,
  saveFormats: [
    {
      label: '.dat',
      title: "SD-card backup, to restore from the radio's SD menu",
      blocked: (image) => (image.fromRadio ? 'An image read from the radio is not a complete SD-card backup' : null),
      file: (image) => ({ name: image.fileName, bytes: image.bytes }),
    },
  ],
  exportedNotice: (name, what) =>
    `${name} saved with ${what}. Copy it to the SD card in the same folder and restore it from the radio's SD menu.`,

  tabs: [
    { id: 'A', label: 'Side A' },
    { id: 'B', label: 'Side B' },
  ],
  slotCount: SLOT_COUNT,
  tabOf: (slot) => slotId(slot).bank,
  slotLabel,
  channels: (image) => readChannels(image).map(viewOf),
  isChanged,
  setEnabled,
  restoreChannel,
  ChannelDialog,

  settings: {
    missing: (image) =>
      hasSettings(image)
        ? null
        : 'A memory backup (MEM…) holds only the channels. Load a full backup (CLN…) or read the radio to see and change its settings.',
    changed: settingsChanged,
    restore: restoreSettings,
    Panel: Settings,
  },

  cable: {
    baudText: '38400 baud, 8N1',
    transferSize: RADIO_TRANSFER_SIZE,
    read: readRadio,
    write: (port, image, options) => writeRadio(port, image.bytes, options),
    fromRadio: (bytes) => {
      const r = loadImage(RADIO_FILE_NAME, bytes)
      return r.ok ? ok({ ...r.value, fromRadio: true }) : r
    },
    readNotice:
      'Radio memory read. Edit it here and use Radio → Write… to send it back. It cannot be saved as an SD-card backup: the radio does not send its adjustment data over the cable.',
    writeBlocked: (image) =>
      image.layout.kind === 'full' ? null : 'Only a full image (a CLN… backup or one read from the radio) can be written to the radio',
    // The steps follow the manual (Setup menu, 13 RST/CLONE → 7 CLONE) and were checked on an
    // FTM-100D: when reading, the page waits first; when writing, the radio waits first.
    guide: {
      windowsDriver: WINDOWS_DRIVER,
      connect: (
        <>
          <strong>Connect the cable.</strong> Plug the PC connection cable (SCU-20, supplied with the radio) into the{' '}
          <strong>DATA</strong> jack on the back of the radio and into a USB port of this computer. Turn the radio on.
        </>
      ),
      prepare: (
        <>
          <strong>Prepare the radio.</strong> Press and hold <strong>DISP SETUP</strong> for over one second to open the
          Setup menu. Rotate the DIAL to <strong>13 RST/CLONE</strong> and press the DIAL, then select{' '}
          <strong>7 CLONE</strong> and press the DIAL.
        </>
      ),
      startRead: (
        <>
          <strong>Start.</strong> Press <strong>Start reading</strong> below <em>first</em>, then within a minute select{' '}
          <strong>This radio → other</strong> on the radio and press <strong>OK</strong>. Leave the cable connected
          until the transfer ends (about 20 seconds).
        </>
      ),
      startWrite: (
        <>
          <strong>Start.</strong> On the radio select <strong>Other → This radio</strong> and press <strong>OK</strong>{' '}
          <em>first</em>: the radio waits. Then press <strong>Start writing</strong> below. Leave the cable connected until
          the transfer ends (about 30 seconds).
        </>
      ),
      writeWarning:
        'This replaces the memory channels and settings of the radio with the ones in this page. The radio keeps its own adjustment data. To be safe, read the radio or make an SD-card backup first.',
    },
  },
}
