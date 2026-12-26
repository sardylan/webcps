// The settings of the GD-88. Only the ones listed here are written; every other byte is kept.
//
// Left out, because how the radio stores them is not certain: the tone of the analog APRS (0xE9D),
// the prompts of the roaming (0x1383) and the "scan running" menu entry.

import { bits, hex, indexed, isAllowed, ON_OFF, setting as menuSetting, type MenuSetting, type MenuValues, type Place } from '../../../codec/menu'
import { fail, message, ok, type Label, type Message, type Result } from '../../../codec/result'
import { formatMhz, parseMhz } from '../../../codec/frequency'
import { MAX_DMR_ID } from './contact'
import { byteAt, numberBytes, readNumber, type Gd88Image } from './image'
import { channelRefs, CURRENT_CHANNEL } from './lists'

/** The groups of settings of each part of the page, in order. */
const GROUPS = {
  /** Only texts. */
  device: [],
  radio: ['general', 'limits', 'powerSaving', 'roaming'],
  menu: ['menuContacts', 'menuService', 'menuMessage', 'menuCallLog', 'menuScan', 'menuLocal', 'menuParameters', 'menuTone', 'menuAppendix', 'menuRecord', 'menuDevice'],
  other: ['promptTone', 'indicators', 'micGain'],
  dmr: ['manualDial', 'dtmf', 'remote', 'gps', 'manDown', 'encryption'],
  aprs: ['aprs', 'digital1', 'digital2', 'digital3', 'digital4', 'digital5', 'digital6', 'digital7', 'digital8'],
  buttons: ['buttons'],
} as const
export type SettingsTab = keyof typeof GROUPS
/** The ones shown together, in order. */
export const SETTINGS_TABS: readonly SettingsTab[] = ['radio', 'buttons', 'aprs', 'dmr', 'other', 'menu']

const options = (list: readonly (readonly [number, Label])[]): MenuValues => ({
  kind: 'options',
  options: list.map(([code, label]) => ({ code, label })),
})
const option = (name: string): Message => message(`radioddity/gd88:option.${name}`)

/** Consecutive codes, from `first`, each a step more than the one before. */
const steps = (first: number, last: number, unit: string, step = 1, start = first * step): [number, string][] =>
  Array.from({ length: last - first + 1 }, (_, i) => [first + i, `${start + i * step}${unit}`])
const orOff = (list: [number, string][]): MenuValues => options([[0, 'OFF'], ...list])

const setting = (id: string, group: string, place: Place, values: MenuValues, note?: string): MenuSetting =>
  menuSetting(id, `radioddity/gd88:group.${group}`, `radioddity/gd88:menu.${id}`, place, values, note)

/** One bit; `bit` is its place, from 0. */
const flag = (id: string, group: string, offset: number, bit: number): MenuSetting => setting(id, group, bits(offset, bit, 1), ON_OFF)

/** The bits of `mask` where they are, for codes that are not next to each other. */
const masked = (offset: number, mask: number): Place => ({
  where: `${hex(offset)} & ${hex(mask)}`,
  read: (bytes) => byteAt(bytes, offset) & mask,
  write: (bytes, value) => {
    bytes[offset] = (byteAt(bytes, offset) & ~mask) | (value & mask)
  },
})

const numberAt = (offset: number, length: number): Place => ({
  where: hex(offset),
  read: (bytes) => readNumber(bytes, offset, length),
  write: (bytes, value) => bytes.set(numberBytes(value, length), offset),
})

const UNCHECKED = 'radioddity/gd88:settings.unchecked'

const BUTTONS: ReadonlyMap<number, string> = new Map([
  [0x00, 'undefined'],
  [0x01, 'power'],
  [0x02, 'backlight'],
  [0x03, 'keyLock'],
  [0x04, 'vox'],
  [0x05, 'zone'],
  [0x06, 'scan'],
  [0x07, 'scanMode'],
  [0x08, 'talkAround'],
  [0x09, 'alarm'],
  [0x0a, 'encryption'],
  [0x0b, 'contacts'],
  [0x0c, 'sms'],
  [0x0d, 'radioRevive'],
  [0x0e, 'radioDetection'],
  [0x0f, 'radioKill'],
  [0x10, 'remoteMonitor'],
  [0x11, 'monitor'],
  [0x12, 'permanentMonitor'],
  [0x13, 'toneBurst'],
  [0x1b, 'gps'],
  [0x26, 'manDown'],
  [0x2c, 'record'],
  [0x31, 'dtmf'],
  [0x34, 'roaming'],
  [0x35, 'relay'],
  [0x36, 'relayMonitor'],
  [0x3e, 'promiscuous'],
  [0xff, 'notUsed'],
])
const BUTTON_VALUES = options([...BUTTONS].map(([code, name]) => [code, message(`radioddity/gd88:button.${name}`)]))

export const GPS_CHANNEL = 0x1354
export const DIGITAL_APRS = Array.from({ length: 8 }, (_, i) => ({ number: i + 1, offset: 0x0e4b + i * 8 }))
const labelled = (id: string, name: string, group: string, place: Place, values: MenuValues): MenuSetting =>
  menuSetting(id, `radioddity/gd88:group.${group}`, `radioddity/gd88:menu.${name}`, place, values)

export const MENU_SETTINGS: readonly MenuSetting[] = [
  setting('language', 'general', masked(0x95, 0x10), options([[0x10, 'English'], [0, '中文']])),
  setting('backlight', 'general', masked(0x95, 0x28), options([[0, 'OFF'], [0x08, 'ON'], [0x20, 'AUTO']])),
  setting('keyLock', 'general', masked(0x95, 0x44), options([[0, 'OFF'], [0x04, 'AUTO'], [0x40, option('manual')], [0x44, option('manualAuto')]])),
  setting('endTone', 'general', bits(0x1381, 0, 2), indexed(['55 Hz', '120°', '180°', '240°'])),
  setting('scanMode', 'general', bits(0x137d, 0, 2), options([[0, option('carrier')], [1, option('time')], [2, option('search')]])),
  setting('record', 'general', bits(0x1380, 0, 2), indexed(['OFF', 'TX', 'RX', 'TX/RX'])),
  setting('squelchA', 'limits', bits(0x93, 0, 4), options(steps(0, 9, ''))),
  setting('squelchB', 'limits', bits(0x93, 4, 4), options(steps(0, 9, ''))),
  flag('busyLockout', 'limits', 0xa6, 7),
  setting('timeout', 'limits', bits(0x134f), orOff(steps(1, 49, ' s', 10, 20))),
  flag('vox', 'limits', 0xa6, 6),
  setting('voxSensitivity', 'limits', bits(0xa6, 0, 4), options(steps(0, 11, '', 1, 1))),
  flag('powerSaving', 'powerSaving', 0x96, 2),
  setting('powerSavingRatio', 'powerSaving', bits(0x96, 3, 2), indexed(['1 : 1', '1 : 2', '1 : 4'])),
  setting('powerSavingDelay', 'powerSaving', bits(0xa3), options(steps(10, 60, ' s'))),
  flag('roaming', 'roaming', 0x137b, 0),
  setting('roamingMode', 'roaming', bits(0x1375, 0, 2), options([[0, 'AUTO'], [1, option('manual')], [2, option('strongest')]])),
  setting('roamingRssi', 'roaming', bits(0x1376), options(Array.from({ length: 36 }, (_, i) => [i, `−${90 + i} dBm`]))),
  setting('connectCheck', 'roaming', bits(0x1377), { kind: 'number', min: 0, max: 255, unit: 's' }),
  setting('repeaterCheck', 'roaming', bits(0x1378), { kind: 'number', min: 0, max: 255, unit: 's' }),
  setting('connectTimer', 'roaming', bits(0x1379, 0, 4), options(steps(0, 9, '', 1, 1)), UNCHECKED),

  flag('showContactList', 'menuContacts', 0xae, 0),
  flag('showNewContact', 'menuContacts', 0xae, 1),
  flag('showManualDial', 'menuContacts', 0xae, 2),
  flag('showHamContacts', 'menuContacts', 0xae, 3),
  flag('showHamGroups', 'menuContacts', 0xae, 4),
  flag('showCallAlert', 'menuService', 0xba, 1),
  flag('showRadioCheck', 'menuService', 0xba, 0),
  flag('showRadioEnable', 'menuService', 0xba, 4),
  flag('showRadioDisable', 'menuService', 0xba, 3),
  flag('showRadioMonitor', 'menuService', 0xba, 2),
  flag('showWrite', 'menuMessage', 0xaf, 0),
  flag('showQuickMessages', 'menuMessage', 0xaf, 1),
  flag('showInbox', 'menuMessage', 0xaf, 2),
  flag('showOutbox', 'menuMessage', 0xaf, 3),
  flag('showDrafts', 'menuMessage', 0xaf, 4),
  flag('showOutgoing', 'menuCallLog', 0xb0, 0),
  flag('showReceived', 'menuCallLog', 0xb0, 1),
  flag('showMissed', 'menuCallLog', 0xb0, 2),
  flag('showScanList', 'menuScan', 0xb1, 1),
  flag('showScanMode', 'menuScan', 0xb1, 2),
  flag('showScanOnOff', 'menuScan', 0xb1, 0),
  flag('showRoaming', 'menuScan', 0xb1, 3),
  flag('showLanguage', 'menuLocal', 0xb3, 0),
  flag('showKeyLock', 'menuLocal', 0xb3, 1),
  flag('showBacklight', 'menuLocal', 0xb3, 2),
  flag('showLeds', 'menuLocal', 0xb3, 3),
  flag('showLocalRepeat', 'menuLocal', 0xbc, 0),
  flag('showDisplayMode', 'menuLocal', 0xb3, 4),
  flag('showVox', 'menuLocal', 0xb3, 5),
  flag('showChannelSwitch', 'menuLocal', 0xb3, 6),
  flag('showFactoryReset', 'menuLocal', 0xb3, 7),
  flag('showVfo', 'menuLocal', 0xbb, 0),
  flag('showSfr', 'menuLocal', 0xbd, 1),
  flag('showTimeout', 'menuParameters', 0xb5, 0),
  flag('showPower', 'menuParameters', 0xb5, 1),
  flag('showSlotRepeat', 'menuParameters', 0xb5, 2),
  flag('showEndTone', 'menuParameters', 0xbd, 0),
  flag('showBusyLockout', 'menuParameters', 0xb5, 6),
  flag('showSquelch', 'menuParameters', 0xb5, 4),
  flag('showSignalling', 'menuParameters', 0xb5, 7),
  flag('showBandwidth', 'menuParameters', 0xb5, 5),
  flag('showSleep', 'menuParameters', 0xb5, 3),
  flag('showEncryption', 'menuParameters', 0xb4, 0),
  flag('showProfiles', 'menuTone', 0xb6, 0),
  flag('showKeyTone', 'menuTone', 0xb6, 1),
  flag('showMessageTone', 'menuTone', 0xb6, 3),
  flag('showPowerOnTone', 'menuTone', 0xb6, 7),
  flag('showPrivateTone', 'menuTone', 0xb6, 4),
  flag('showGroupTone', 'menuTone', 0xb6, 5),
  flag('showCallTone', 'menuTone', 0xb6, 6),
  flag('showGps', 'menuAppendix', 0xb7, 0),
  flag('showFmRadio', 'menuAppendix', 0xb7, 2),
  flag('showTime', 'menuAppendix', 0xb7, 3),
  flag('showDtmf', 'menuAppendix', 0xb7, 4),
  flag('showHeadset', 'menuAppendix', 0xb7, 5),
  flag('showAprs', 'menuAppendix', 0xb7, 6),
  flag('showRecordSet', 'menuRecord', 0xb8, 0),
  flag('showRecordList', 'menuRecord', 0xb8, 1),
  flag('showRecordClear', 'menuRecord', 0xb8, 2),
  flag('showRecordSpace', 'menuRecord', 0xb8, 3),
  flag('showRadioId', 'menuDevice', 0xb9, 0),
  flag('showRxGroups', 'menuDevice', 0xb9, 1),
  flag('showZoneList', 'menuDevice', 0xb2, 0),
  flag('showChannelContact', 'menuDevice', 0xb9, 2),
  flag('showVersion', 'menuDevice', 0xb9, 3),

  setting('profile', 'promptTone', bits(0xa7, 0, 1), options([[0, option('standard')], [1, option('silent')]])),
  flag('keyTone', 'promptTone', 0xab, 7),
  setting('keyToneVolume', 'promptTone', bits(0xab, 0, 4), options(steps(1, 13, ''))),
  flag('bootTone', 'promptTone', 0x95, 1),
  setting('smsTone', 'promptTone', bits(0xa8, 0, 4), orOff(steps(1, 5, ''))),
  setting('privateTone', 'promptTone', bits(0xa9, 0, 4), orOff(steps(1, 5, '')), UNCHECKED),
  setting('groupTone', 'promptTone', bits(0xaa, 0, 4), orOff(steps(1, 5, '')), UNCHECKED),
  flag('hangUpTone', 'promptTone', 0x12d8, 0),
  flag('batteryTone', 'promptTone', 0xac, 7),
  setting('batteryToneVolume', 'promptTone', bits(0xac, 0, 4), options(steps(1, 13, ''))),
  flag('ledAll', 'indicators', 0xad, 4),
  flag('ledTx', 'indicators', 0xad, 3),
  flag('ledRx', 'indicators', 0xad, 2),
  flag('ledScan', 'indicators', 0xad, 1),
  flag('ledBattery', 'indicators', 0xad, 0),
  flag('micGain1', 'micGain', 0xa4, 7),
  setting('micLevel1', 'micGain', bits(0xa4, 0, 3), options(steps(0, 5, ' dB', 4))),
  flag('micGain2', 'micGain', 0xa5, 7),
  setting('micLevel2', 'micGain', bits(0xa5, 0, 5), options(steps(0, 31, ' dB'))),
  setting('micLevelAnalog', 'micGain', bits(0x12ea, 0, 5), options(steps(1, 31, ' dB'))),

  setting('privateHang', 'manualDial', bits(0x1351, 0, 4), options(steps(0, 14, ' ms', 500))),
  setting('groupHang', 'manualDial', bits(0x1350), options([...steps(0, 14, ' ms', 500), [15, '30 s'], [16, '60 s']])),
  setting('dtmfOn', 'dtmf', bits(0x1363), ON_OFF),
  setting('dtmfVolume', 'dtmf', bits(0x1373, 0, 4), orOff(steps(1, 12, ''))),
  setting('dtmfDuration', 'dtmf', bits(0x1371), options(steps(5, 50, ' ms', 10))),
  setting('dtmfInterval', 'dtmf', bits(0x1372), options(steps(5, 50, ' ms', 10))),
  setting('importDelay', 'dtmf', bits(0x1370), options(steps(5, 50, ' ms', 10))),
  setting('monitorDuration', 'remote', bits(0x0fac), options(steps(0, 11, ' s', 10, 10))),
  flag('monitorDecode', 'remote', 0x0fad, 7),
  flag('detectionDecode', 'remote', 0x0fad, 5),
  flag('reviveDecode', 'remote', 0x0fad, 4),
  flag('killDecode', 'remote', 0x0fad, 6),
  flag('callAlert', 'remote', 0x0fad, 3),
  flag('gpsOn', 'gps', 0x137a, 0),
  setting('gpsInterval', 'gps', bits(0x1353), orOff([...steps(1, 5, ' s', 10), ...steps(6, 255, ' min', 1, 1)])),
  flag('manDownOn', 'manDown', 0x1384, 0),
  setting('manDownInterval', 'manDown', bits(0x1352), { kind: 'number', min: 0, max: 255, unit: 'min' }),
  setting('manDownAngle', 'manDown', bits(0x1358), { kind: 'number', min: 0, max: 90, unit: '°' }),
  setting('manDownDuration', 'manDown', bits(0x1359), { kind: 'number', min: 0, max: 255, unit: 's' }),
  setting('encryptionLevel', 'encryption', bits(0x122e), options([[0, 'OFF'], [1, option('low')], [2, option('medium')], [3, option('high')], [4, option('enhanced')], [5, 'AES-256']])),

  setting('aprsPower', 'aprs', bits(0x0ea1, 0, 1), options([[0, option('low')], [1, option('high')]])),
  setting('aprsTxDelay', 'aprs', bits(0x0e9f), options(steps(0, 255, ' ms', 20))),
  setting('aprsPrewave', 'aprs', bits(0x0ea0), options(steps(0, 255, ' ms', 10))),
  setting('aprsSsid', 'aprs', bits(0x0ea4), options(steps(0, 15, ''))),
  setting('aprsDestSsid', 'aprs', bits(0x0ea3), options(steps(0, 15, ''))),
  flag('aprsTone', 'aprs', 0x0ea2, 0),
  setting('aprsBeacon', 'aprs', bits(0x0e8e, 0, 1), options([[1, 'GPS'], [0, option('fixed')]])),
  setting('aprsNorthSouth', 'aprs', bits(0x0e8f, 0, 1), options([[0, option('north')], [1, option('south')]])),
  setting('aprsEastWest', 'aprs', bits(0x0e90, 0, 1), options([[0, option('east')], [1, option('west')]])),
  setting('aprsManualInterval', 'aprs', bits(0x0e8b), { kind: 'number', min: 0, max: 255, unit: 's' }),
  setting('aprsAutoInterval', 'aprs', bits(0x0e8c), options(steps(0, 255, ' s', 30))),
  ...DIGITAL_APRS.flatMap(({ number, offset }) => [
    labelled(`digital${number}Id`, 'digitalId', `digital${number}`, numberAt(offset + 4, 3), { kind: 'number', min: 0, max: MAX_DMR_ID, unit: '' }),
    labelled(`digital${number}Type`, 'digitalType', `digital${number}`, bits(offset + 7, 2, 1), options([[0, option('private')], [1, option('group')]])),
    labelled(`digital${number}Slot`, 'digitalSlot', `digital${number}`, bits(offset + 7, 0, 2), options([[0, option('currentSlot')], [1, 'TS1'], [2, 'TS2']])),
    labelled(`digital${number}Ptt`, 'digitalPtt', `digital${number}`, bits(offset + 7, 3, 1), ON_OFF),
  ]),

  setting('longPress', 'buttons', bits(0xc1), options(Array.from({ length: 10 }, (_, i) => [i, `${((i + 1) / 2).toFixed(1)} s`]))),
  ...[1, 2, 3, 4].flatMap((n) => [
    setting(`p${n}Short`, 'buttons', bits(0xc1 + n * 2), BUTTON_VALUES),
    setting(`p${n}Long`, 'buttons', bits(0xc0 + n * 2), BUTTON_VALUES),
  ]),
]

/** The settings of a tab, in order; the ones that refer to a channel offer the channels of the image. */
export const settingsOf = (image: Gd88Image, tab: SettingsTab): MenuSetting[] => {
  const channels = tab === 'dmr' || tab === 'aprs' ? [...channelRefs(image)] : []
  const all = [
    menuSetting('gpsChannel', 'radioddity/gd88:group.gps', 'radioddity/gd88:menu.gpsChannel', numberAt(GPS_CHANNEL, 4), options([[0, 'OFF'], [CURRENT_CHANNEL, option('current')], ...channels])),
    ...DIGITAL_APRS.map(({ number, offset }) =>
      menuSetting(`digital${number}Channel`, `radioddity/gd88:group.digital${number}`, 'radioddity/gd88:menu.digitalChannel', numberAt(offset, 4), options([[CURRENT_CHANNEL, option('current')], ...channels])),
    ),
    ...MENU_SETTINGS,
  ]
  return GROUPS[tab].flatMap((group: string) => all.filter((s) => s.group === `radioddity/gd88:group.${group}`))
}

/** A setting typed as text. */
export interface TextSetting {
  id: string
  tab: SettingsTab
  label: Label
  hint?: Message
  offset: number
  length: number
  /** The most characters, and the ones it may hold (null drops one). */
  max: number
  character: (c: string) => string | null
  decode: (field: Uint8Array) => string
  encode: (text: string) => Result<Uint8Array>
}

const decodeText = (field: Uint8Array): string => {
  const end = field.findIndex((b) => b === 0 || b === 0xff)
  return [...(end < 0 ? field : field.subarray(0, end))].map((b) => (b >= 0x20 && b < 0x7f ? String.fromCharCode(b) : '?')).join('')
}

const printable = (c: string): string | null => (/^[ -~]$/.test(c) ? c : null)
const callsign = (c: string): string | null => (/^[A-Z0-9]$/.test(c.toUpperCase()) ? c.toUpperCase() : null)
const dtmf = (c: string): string | null => (/^[0-9A-D*#]$/.test(c.toUpperCase()) ? c.toUpperCase() : null)
const symbol = (c: string): string | null => (/^[!-~]$/.test(c) ? c : null)
const decimal = (c: string): string | null => (/^[\d.]$/.test(c) ? c : c === ',' ? '.' : null)

const ascii = (id: string, tab: SettingsTab, offset: number, length: number, max: number, character: TextSetting['character'], label?: Label): TextSetting => ({
  id,
  tab,
  label: label ?? message(`radioddity/gd88:text.${id}`),
  hint: message('radioddity/gd88:settings.textHint', { max }),
  offset,
  length,
  max,
  character,
  decode: decodeText,
  encode: (text) =>
    text.length > max
      ? fail('error.nameLength', { max })
      : [...text].every((c) => character(c) === c)
        ? ok(Uint8Array.from({ length }, (_, i) => (i < text.length ? text.charCodeAt(i) : 0)))
        : fail('radioddity/gd88:error.nameCharacter'),
})

/** Degrees in units of 1/100,000, without a sign: another setting holds the hemisphere. */
const degrees = (id: string, offset: number, limit: number): TextSetting => ({
  id,
  tab: 'aprs',
  label: message(`radioddity/gd88:text.${id}`),
  offset,
  length: 4,
  max: 9,
  character: decimal,
  decode: (field) => (readNumber(field, 0, 4) / 100_000).toFixed(5),
  encode: (text) => {
    const value = /^\d{1,3}(\.\d{0,5})?$/.test(text) ? Math.round(Number(text) * 100_000) : Number.NaN
    return value >= 0 && value < limit * 100_000 ? ok(numberBytes(value, 4)) : fail('radioddity/gd88:error.degrees', { max: limit })
  },
})

export const TEXT_SETTINGS: readonly TextSetting[] = [
  ascii('radioName', 'device', 0x80, 16, 16, printable),
  {
    id: 'dmrId',
    tab: 'device',
    label: message('radioddity/gd88:text.dmrId'),
    offset: 0x90,
    length: 3,
    max: 8,
    character: (c) => (/^\d$/.test(c) ? c : null),
    decode: (field) => String(readNumber(field, 0, 3)),
    encode: (text) => {
      const id = /^\d+$/.test(text) ? Number(text) : 0
      return id >= 1 && id <= MAX_DMR_ID ? ok(numberBytes(id, 3)) : fail('error.range', { min: 1, max: MAX_DMR_ID })
    },
  },
  ascii('dtmfCode', 'dmr', 0x1364, 11, 11, dtmf),
  {
    id: 'aprsFrequency',
    tab: 'aprs',
    label: message('radioddity/gd88:text.aprsFrequency'),
    offset: 0x0e99,
    length: 4,
    max: 9,
    character: decimal,
    // In units of 10 Hz, unlike the channels.
    decode: (field) => formatMhz(readNumber(field, 0, 4) * 10),
    encode: (text) => {
      const hz = parseMhz(text)
      return !hz.ok
        ? hz
        : hz.value % 10 !== 0
          ? fail('error.frequency')
          : (hz.value >= 136_000_000 && hz.value <= 174_000_000) || (hz.value >= 400_000_000 && hz.value <= 480_000_000)
            ? ok(numberBytes(hz.value / 10, 4))
            : fail('radioddity/gd88:error.aprsRange')
    },
  },
  ascii('aprsCallsign', 'aprs', 0x0eab, 6, 6, callsign),
  ascii('aprsDestination', 'aprs', 0x0ea5, 6, 6, callsign),
  ascii('aprsSymbolTable', 'aprs', 0x0eb1, 1, 1, symbol),
  ascii('aprsSymbol', 'aprs', 0x0eb2, 1, 1, symbol),
  // The radio needs a 0 after these.
  ascii('aprsPath', 'aprs', 0x0eb3, 20, 19, printable),
  ascii('aprsText', 'aprs', 0x0ec7, 60, 59, printable),
  degrees('aprsLatitude', 0x0e91, 90),
  degrees('aprsLongitude', 0x0e95, 180),
  ...Array.from({ length: 16 }, (_, i) =>
    ascii(`message${i + 1}`, 'other', 0x0fae + i * 40, 40, 39, printable, message('radioddity/gd88:text.message', { number: i + 1 })),
  ),
]

const textsOf = (tab: SettingsTab): TextSetting[] => TEXT_SETTINGS.filter((s) => s.tab === tab)
const fieldOf = (image: Gd88Image, { offset, length }: TextSetting): Uint8Array => image.bytes.subarray(offset, offset + length)

/** What the radio says of itself, only shown. */
export const DEVICE_INFO: readonly { name: string; read: (image: Gd88Image) => string }[] = [
  ...(
    [
      ['model', 0x20, 16],
      ['firmware', 0x30, 31],
      ['firmwareId', 0x70, 16],
      ['serial', 0x10, 16],
      ['factory', 0x00, 16],
      ['updated', 0x60, 16],
      ['range', 0x50, 8],
    ] as const
  ).map(([name, offset, length]) => ({ name, read: (image: Gd88Image) => decodeText(image.bytes.subarray(offset, offset + length)) })),
]

/** The values of a tab as typed, by setting id: an option code, a number or a text. */
export type SettingsForm = Record<string, string>

export const readSettings = (image: Gd88Image, tab: SettingsTab): SettingsForm =>
  Object.fromEntries([
    ...settingsOf(image, tab).map((s) => [s.id, String(s.read(image.bytes))]),
    ...textsOf(tab).map((s) => [s.id, s.decode(fieldOf(image, s))]),
  ])

/** By setting id; the ones of a menu setting are `menu.<id>`. */
export type SettingsErrors = Partial<Record<string, Message>>

/** Stores the settings of a tab that differ from the stored ones; changes nothing when one is not valid. */
export const saveSettings = (image: Gd88Image, tab: SettingsTab, form: SettingsForm): { image: Gd88Image; errors: SettingsErrors } => {
  const stored = readSettings(image, tab)
  const bytes = image.bytes.slice()
  const errors: SettingsErrors = {}
  for (const s of settingsOf(image, tab).filter(({ id }) => form[id] !== stored[id])) {
    const text = form[s.id] ?? ''
    const value = /^\d+$/.test(text) ? Number(text) : Number.NaN
    if (isAllowed(s, value)) {
      s.write(bytes, value)
    } else {
      errors[`menu.${s.id}`] = s.values.kind === 'number' ? message('error.range', { min: s.values.min, max: s.values.max }) : message('error.option')
    }
  }
  for (const s of textsOf(tab).filter(({ id }) => form[id] !== stored[id])) {
    const field = s.encode(form[s.id] ?? '')
    if (field.ok) {
      bytes.set(field.value, s.offset)
    } else {
      errors[s.id] = field.error
    }
  }
  return Object.keys(errors).length > 0 ? { image, errors } : { image: { ...image, bytes }, errors }
}

export const settingsChanged = (a: Gd88Image, b: Gd88Image, tab: SettingsTab): boolean =>
  settingsOf(a, tab).some((s) => s.read(a.bytes) !== s.read(b.bytes)) ||
  textsOf(tab).some((s) => {
    const field = fieldOf(b, s)
    return fieldOf(a, s).some((byte, i) => byte !== field[i])
  })

/** Puts back the settings of a tab as they are in `source`. */
export const restoreSettings = (image: Gd88Image, source: Gd88Image, tab: SettingsTab): Gd88Image => {
  const bytes = image.bytes.slice()
  settingsOf(image, tab).forEach((s) => s.write(bytes, s.read(source.bytes)))
  textsOf(tab).forEach((s) => bytes.set(fieldOf(source, s), s.offset))
  return { ...image, bytes }
}
