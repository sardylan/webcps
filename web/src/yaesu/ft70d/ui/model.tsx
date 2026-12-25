// The FT-70D in the shared editor: its codec, channel dialog, settings panel and cable.

import { isChanged, listOf, readChannels, restoreChannel, setEnabled, slotLabel, SLOT_COUNT, type Channel } from '../codec/channel'
import {
  ft70dFile,
  formatIdentification,
  ID_LENGTH,
  imageFromRadio,
  imgFile,
  loadImage,
  sameIdentification,
  type Ft70Image,
} from '../codec/image'
import { restoreSettings, settingsChanged } from '../codec/settings'
import {
  DCS_SQUELCH,
  formatMode,
  formatPower,
  formatPrTone,
  formatSkip,
  formatSquelch,
  formatStep,
  PR_FREQ_SQUELCH,
  TONE_SQUELCH,
} from '../codec/tables'
import { formatDcs, formatTone } from '../../../codec/tones'
import { formatMhz } from '../../../codec/frequency'
import { ok } from '../../../codec/result'
import { FT70D } from '../../devices'
import { losesUsbData } from '../../../serial/support'
import { WINDOWS_DRIVER } from '../../serial/cable'
import { readRadio, writeRadio } from '../serial/radio'
import { TRANSFER_SIZE } from '../serial/clone'
import type { ChannelView, RadioModel } from '../../../ui/model'
import { ChannelDialog, Settings, Welcome } from './parts'
import { lastRadioId, rememberRadioId } from './radioId'

/** Name of an image read from the radio: the radio's own format, which CHIRP also opens. */
export const RADIO_FILE_NAME = 'FT70D-radio.img'

/** The file name with another extension. */
const withExtension = (fileName: string, extension: string): string => `${fileName.replace(/\.[^.]*$/, '')}.${extension}`

/**
 * Why the image's identification may not suit the radio: it differs from the one of the last
 * radio read here. The radio waiting to receive sends nothing, so this is all the page can check.
 */
const identificationWarning = (image: Ft70Image): string | null => {
  const last = lastRadioId()
  return image.id !== null && last !== null && !sameIdentification(image.id, last)
    ? `This image is for an FT-70D of another version: ${formatIdentification(image.id)}, while the last radio read here is ${formatIdentification(
        last,
      )}. Write it only to a radio of the image's version: its band plan and options may not suit another one.`
    : null
}

const shiftText = (c: Channel): string =>
  c.duplex === 'minus'
    ? `− ${(c.offsetHz / 1_000_000).toFixed(3)}`
    : c.duplex === 'plus'
      ? `+ ${(c.offsetHz / 1_000_000).toFixed(3)}`
      : c.duplex === 'split'
        ? `TX ${formatMhz(c.txHz ?? 0)}`
        : ''

const squelchText = (c: Channel): string => {
  const parts = [
    ...(TONE_SQUELCH.has(c.squelchCode) ? [formatTone(c.toneIndex)] : []),
    ...(DCS_SQUELCH.has(c.squelchCode) ? [formatDcs(c.dcsIndex)] : []),
    ...(c.squelchCode === PR_FREQ_SQUELCH ? [formatPrTone(c.prToneCode)] : []),
  ]
  return c.squelchCode === 0 ? '' : `${formatSquelch(c.squelchCode)} ${parts.join(' / ')}`.trim()
}

const modeText = (c: Channel): string => {
  const analog = c.modeCode === 0 && c.narrow ? 'NFM' : formatMode(c.modeCode)
  switch (c.digital) {
    case 'analog':
      return analog
    case 'dn':
      return 'DN'
    case 'vw':
      return 'VW'
    default:
      return `AMS (${c.digital === 'ams-analog' ? analog : c.digital === 'ams-dn' ? 'DN' : 'VW'})`
  }
}

export const viewOf = (c: Channel): ChannelView => ({ ...view(c), ...(c.switchable ? {} : { fixed: true }) })

const view = (c: Channel): ChannelView =>
  c.valid
    ? {
        slot: c.slot,
        used: c.used,
        name: c.name,
        rxHz: c.rxHz,
        shift: shiftText(c),
        squelch: squelchText(c),
        power: formatPower(c.powerCode).split(' ')[0] ?? '',
        skip: c.skipCode === 0 ? '' : formatSkip(c.skipCode),
        step: formatStep(c.stepCode),
        mode: modeText(c),
      }
    : { slot: c.slot, used: c.used, name: '', rxHz: 0, shift: '', squelch: '', power: '', skip: '', step: '', mode: '' }

export const ft70d: RadioModel<Ft70Image> = {
  device: FT70D,
  accept: '.img,.ft70d,.dat',
  // A file without the radio's identification gets the one of the last radio read, so it can be
  // written and saved as an image.
  load: (fileName, bytes) => {
    const result = loadImage(fileName, bytes)
    if (!result.ok || result.value.id !== null) {
      return result
    }
    const last = lastRadioId()
    return ok(last === null ? result.value : { ...result.value, id: last, idFromLastRadio: true })
  },
  loadedNotice: (image) =>
    [
      `${image.fileName} loaded (${
        image.container.kind === 'image' ? 'radio image' : image.container.kind === 'document' ? '.ft70d file' : 'memory buffer'
      }).`,
      ...(image.id === null
        ? ['To write it to the radio, read the radio once first: this file does not hold its identification.']
        : image.idFromLastRadio === true
          ? ['Write to radio sends it with the identification of the radio last read here.']
          : []),
      ...[identificationWarning(image) ?? []].flat(),
    ].join(' '),
  Welcome,
  saveFormats: [
    {
      label: '.img',
      title: 'Radio image, as the radio sends it: this page and CHIRP open it',
      blocked: (image) =>
        image.id === null ? "This file does not hold the radio's identification: read the radio once with this page, then open the file again." : null,
      file: (image) => ({ name: withExtension(image.fileName, 'img'), bytes: imgFile(image) ?? new Uint8Array(0) }),
    },
    {
      label: '.ft70d',
      title: 'The same memory as a .ft70d document',
      blocked: () => null,
      file: (image) => ({ name: withExtension(image.fileName, 'ft70d'), bytes: ft70dFile(image) }),
    },
  ],
  exportedNotice: (name, what) => `${name} saved with ${what}.`,

  tabs: [
    { id: 'memory', label: 'Memories' },
    { id: 'pms', label: 'PMS' },
    { id: 'skip', label: 'Skip search' },
    { id: 'home', label: 'Home' },
  ],
  slotCount: SLOT_COUNT,
  tabOf: listOf,
  slotLabel,
  channels: (image) => readChannels(image).map(viewOf),
  isChanged,
  setEnabled,
  restoreChannel,
  ChannelDialog,

  settings: {
    missing: () => null,
    changed: settingsChanged,
    restore: restoreSettings,
    Panel: Settings,
  },

  cable: {
    baudText: '38400 baud, 8N1',
    transferSize: TRANSFER_SIZE,
    read: readRadio,
    write: writeRadio,
    fromRadio: (bytes) => {
      const id = bytes.subarray(0, ID_LENGTH)
      rememberRadioId(id)
      return ok(imageFromRadio(RADIO_FILE_NAME, id, bytes.subarray(ID_LENGTH)))
    },
    readNotice:
      'Radio memory read. Edit it here, then use Radio → Write… to send it back, or save it as a file: .img (this page and CHIRP) or .ft70d.',
    writeCheck: identificationWarning,
    writeBlocked: (image) =>
      image.id === null
        ? "This file does not hold the radio's identification (bare buffers and some .ft70d files do not): read the radio once with this page, then open the file again."
        : null,
    // CHIRP's instructions for the keys; checked on a radio (ft70d-format.md).
    guide: {
      windowsDriver: WINDOWS_DRIVER,
      readWarning: losesUsbData(navigator.userAgent)
        ? 'On a Mac, this browser loses part of what this radio sends, so reading usually fails. Use Firefox to read it.'
        : null,
      connect: (
        <>
          <strong>Connect the cable.</strong> Plug a USB cable into the radio's USB port and into this computer. Turn
          the radio off.
        </>
      ),
      prepare: (
        <>
          <strong>Put the radio in clone mode.</strong> Press and hold the <strong>AMS</strong> key, and turn the
          radio on while holding it: <strong>ADMS</strong> appears on the display. Turn it off and on this way before
          every transfer: a radio that has already sent once sends its memory in another form, which the page refuses.
        </>
      ),
      startRead: (
        <>
          <strong>Start.</strong> Press <strong>Start reading</strong> below <em>first</em>, then within a minute press{' '}
          <strong>BAND</strong> on the radio to send. Leave the cable connected until the transfer ends (about 20
          seconds).
        </>
      ),
      startWrite: (
        <>
          <strong>Start.</strong> Press <strong>MODE</strong> on the radio <em>first</em>: it shows{' '}
          <strong>-WAIT-</strong>. Then press <strong>Start writing</strong> below. Leave the cable connected until the
          transfer ends (about 20 seconds).
        </>
      ),
      portAfterPrepare: true,
      writeWarning:
        "This replaces the memory channels and settings of the radio with the ones in this page. To be safe, read the radio and save the image first.",
    },
  },
}
