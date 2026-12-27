// The FT-70D in the shared editor: its codec, channel dialog, settings panel and cable.

import { groupOf, orderChannels, removeChannels, restoreChannels } from '../codec/arrange'
import { isChanged, listOf, readChannels, restoreChannel, setEnabled, slotLabel, type Channel } from '../codec/channel'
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
import { message, ok } from '../../../codec/result'
import { textOf, tr } from '../../../i18n'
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
    ? tr('yaesu/ft70d:file.otherVersion', { image: formatIdentification(image.id), last: formatIdentification(last) })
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
    ...(TONE_SQUELCH.has(c.squelchCode) ? [textOf(formatTone(c.toneIndex))] : []),
    ...(DCS_SQUELCH.has(c.squelchCode) ? [textOf(formatDcs(c.dcsIndex))] : []),
    ...(c.squelchCode === PR_FREQ_SQUELCH ? [textOf(formatPrTone(c.prToneCode))] : []),
  ]
  return c.squelchCode === 0 ? '' : `${textOf(formatSquelch(c.squelchCode))} ${parts.join(' / ')}`.trim()
}

const modeText = (c: Channel): string => {
  const analog = c.modeCode === 0 && c.narrow ? 'NFM' : textOf(formatMode(c.modeCode))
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
        power: textOf(formatPower(c.powerCode)).split(' ')[0] ?? '',
        skip: c.skipCode === 0 ? '' : textOf(formatSkip(c.skipCode)),
        step: textOf(formatStep(c.stepCode)),
        mode: modeText(c),
      }
    : { slot: c.slot, used: c.used, empty: !c.used, name: '', rxHz: 0, shift: '', squelch: '', power: '', skip: '', step: '', mode: '' }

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
      tr(`yaesu/ft70d:file.${image.container.kind}`, { file: image.fileName }),
      ...(image.id === null
        ? [tr('yaesu/ft70d:file.needsId')]
        : image.idFromLastRadio === true
          ? [tr('yaesu/ft70d:file.idFromLast')]
          : []),
      ...[identificationWarning(image) ?? []].flat(),
    ].join(' '),
  Welcome,
  saveFormats: [
    {
      label: '.img',
      title: 'yaesu/ft70d:file.imgTitle',
      blocked: (image) =>
        image.id === null ? tr('yaesu/ft70d:file.imgBlocked') : null,
      file: (image) => ({ name: withExtension(image.fileName, 'img'), bytes: imgFile(image) ?? new Uint8Array(0) }),
    },
    {
      label: '.ft70d',
      title: 'yaesu/ft70d:file.documentTitle',
      blocked: () => null,
      file: (image) => ({ name: withExtension(image.fileName, 'ft70d'), bytes: ft70dFile(image) }),
    },
  ],
  exportedNotice: (name, what) => tr('yaesu/ft70d:file.saved', { file: name, changes: what }),

  tabs: () => [
    { id: 'memory', label: message('yaesu/ft70d:tab.memory') },
    { id: 'pms', label: message('yaesu/ft70d:tab.pms') },
    { id: 'skip', label: message('yaesu/ft70d:tab.skip') },
    { id: 'home', label: message('yaesu/ft70d:tab.home') },
  ],
  tabOf: listOf,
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
      changed: settingsChanged,
      restore: restoreSettings,
      Panel: Settings,
    },
  ],

  cable: {
    transferSize: TRANSFER_SIZE,
    read: readRadio,
    write: writeRadio,
    fromRadio: (bytes) => {
      const id = bytes.subarray(0, ID_LENGTH)
      rememberRadioId(id)
      return ok(imageFromRadio(RADIO_FILE_NAME, id, bytes.subarray(ID_LENGTH)))
    },
    readNotice:
      'yaesu/ft70d:file.read',
    writeCheck: identificationWarning,
    writeBlocked: (image) =>
      image.id === null
        ? tr('yaesu/ft70d:file.writeBlocked')
        : null,
    // The keys are CHIRP's. Power must be removed first: a radio only turned off and on with AMS
    // held shows ADMS too, but its transfer fails (seen on a radio).
    guide: {
      windowsDriver: WINDOWS_DRIVER,
      readWarning: losesUsbData(navigator.userAgent)
        ? 'yaesu/ft70d:guide.readWarning'
        : null,
      connect: 'yaesu/ft70d:guide.connect',
      prepare: 'yaesu/ft70d:guide.prepare',
      prepareWarning: 'yaesu/ft70d:guide.prepareWarning',
      startRead: 'yaesu/ft70d:guide.startRead',
      startWrite: 'yaesu/ft70d:guide.startWrite',
      readNote: 'yaesu/ft70d:guide.readNote',
      portAfterPrepare: true,
      writeWarning:
        'yaesu/ft70d:guide.writeWarning',
    },
  },
}
