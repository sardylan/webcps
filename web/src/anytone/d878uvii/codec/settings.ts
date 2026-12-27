// The settings of the AT-D878UVII Plus. Only the ones listed here are written; every other byte is kept.
//
// Left out: the date format, whose place is not certain. What comes in tables is in rowTables.ts.

import { formatMhz, parseMhz } from '../../../codec/frequency'
import { bits, hex, indexed, ON_OFF, options, orOff, setting as menuSetting, steps, type MenuSetting, type MenuValues, type Place } from '../../../codec/menu'
import { MAX_DMR_ID } from '../../../codec/radioIds'
import { fail, message, ok, type Label, type Message } from '../../../codec/result'
import { aprsSymbol, asciiText, callsign, decimal, printable, type TextSetting } from '../../../codec/settings'
import { DCS, isFrequency, TONES_HZ } from './channel'
import { bcdBytes, byteAt, bytesAt, numberBytes, offsetOf, readBcd, readNumber, type Area, type D878Image } from './image'
import { degreesText, encodeDegrees, latitudeOrLongitude } from './position'
import { decodeDigits, digitOf, DTMF_DIGITS, encodeDigits } from './rows'
import { codeOptions, fmBytes, isFm, OFFSET_REFERENCES, offsetOptions, readFm } from './rowTables'
import { CHANNELS, readNames, ROAMING_ZONES, ZONES } from './tables'

/** The groups of settings of each part of the page, in order. */
const GROUPS = {
  startup: ['startup'],
  radio: ['general', 'analog', 'power', 'vox', 'recording'],
  display: ['display', 'colors', 'backlight'],
  sound: ['tones', 'volume', 'melodyCall', 'melodyIdle', 'melodyReset', 'melodyCallEnd', 'melodyAllCall'],
  buttons: ['shortPress', 'longPress', 'keyLock'],
  dmr: ['calls', 'monitor', 'remote', 'talkerAlias', 'messages', 'encryption', 'primaryId'],
  gps: ['gps'],
  bluetooth: ['bluetooth'],
  repeaters: ['autoRepeater', 'repeaterCheck', 'autoRoaming'],
  aprs: ['aprs', 'aprsAnalog', 'aprsReceive', 'aprsDigital', 'digital1', 'digital2', 'digital3', 'digital4', 'digital5', 'digital6', 'digital7', 'digital8'],
  signalling: ['dtmf', 'twoTone', 'fiveTone'],
  alarm: ['alarmAnalog', 'alarmDigital', 'loneWorker', 'manDown'],
} as const
export type SettingsPartId = keyof typeof GROUPS
export const SETTINGS_PARTS = Object.keys(GROUPS) as SettingsPartId[]

const GENERAL = 0x2500000
const MORE = 0x2501400
const APRS = 0x2501000
const STARTUP_TEXT = 0x2500600
const DMR_TEXT = 0x2501280
const FM_VFO = 0x2480200
const FIVE_TONE = 0x24c1000
const DTMF = 0x24c1080
const TWO_TONE = 0x24c1290
const ALARM = 0x24c1400
const ALARM_CALL = 0x24c1440
const PRIMARY_ID = 0x2582000
export const SETTINGS_AREAS: readonly Area[] = [
  [FM_VFO, 0x10],
  [FIVE_TONE + 0x21, 1],
  [FIVE_TONE + 0x2c, 11],
  [DTMF, 0x50],
  [TWO_TONE, 0x10],
  [ALARM, 0x20],
  [ALARM_CALL, 0x30],
  [GENERAL, 0x100],
  [STARTUP_TEXT, 0x30],
  [APRS, 0x240],
  [DMR_TEXT, 0x30],
  [MORE, 0x80],
  [PRIMARY_ID, 0x20],
]

/** What a setting that names a zone holds for none. */
const NONE = 0xff
/** Codes of the digital APRS in place of a channel. */
export const [VFO_A, VFO_B, CURRENT_CHANNEL] = [4_000, 4_001, 4_002]

const UNCHECKED = 'anytone/d878uvii:settings.unchecked'

const option = (name: string): Message => message(`anytone/d878uvii:option.${name}`)
const named = (...names: string[]): MenuValues => indexed(names.map(option))
/** The first is OFF. */
const offOr = (...names: string[]): MenuValues => indexed(['OFF', ...names.map(option)])
const range = (first: number, last: number, unit: string, step = 1, start = first * step): MenuValues => options(steps(first, last, unit, step, start))

/** The bits at an address of the radio, which is what the page shows. */
const at = (address: number, shift = 0, width = 8): Place => ({ ...bits(offsetOf(address), shift, width), where: bits(address, shift, width).where })
const word = (address: number): Place => ({
  where: hex(address),
  read: (bytes) => readNumber(bytes, offsetOf(address, 2), 2),
  write: (bytes, value) => bytes.set(numberBytes(value, 2), offsetOf(address, 2)),
})
const bcd = (address: number): Place => ({
  where: hex(address),
  read: (bytes) => readBcd(bytes, offsetOf(address, 4)) ?? 0,
  write: (bytes, value) => bytes.set(bcdBytes(value), offsetOf(address, 4)),
})

const setting = (id: string, group: string, place: Place | number, values: MenuValues, note?: string): MenuSetting =>
  menuSetting(id, `anytone/d878uvii:group.${group}`, `anytone/d878uvii:menu.${id}`, typeof place === 'number' ? at(place) : place, values, note)
/** One with the same name as others. */
const labelled = (id: string, label: string, group: string, place: Place, values: MenuValues): MenuSetting => ({ ...setting(label, group, place, values), id })

const LEVELS = indexed(['1', '2', '3', '4', '5'])
const SQUELCH = orOff(steps(1, 5, ''))
const VOLUME = options([[0, option('indoors')], ...steps(1, 8, '')])
const HANG_TIME = options([...steps(0, 29, ' s', 1, 1), [30, '30 min'], [31, option('infinite')]])
const WORK_MODE = named('channel', 'vfo')
const COLORS = named('orange', 'red', 'yellow', 'green', 'turquoise', 'blue', 'white')
const SSID = range(0, 15, '')
const DIRECTION = offOr('positive', 'negative')

/** The functions of a button, in the order of their codes; there is no 46. */
const FUNCTIONS = [
  'off', 'voltage', 'power', 'talkAround', 'reverse', 'encryption', 'call', 'vox', 'vfoChannel', 'subPtt', 'scan', 'broadcast', 'alarm',
  'recordSwitch', 'record', 'messages', 'dial', 'gpsInfo', 'monitor', 'mainChannel', 'hotKey1', 'hotKey2', 'hotKey3', 'hotKey4', 'hotKey5',
  'hotKey6', 'workAlone', 'nuisanceDelete', 'dmrMonitor', 'subChannel', 'priorityZone', 'vfoScan', 'micQuality', 'lastCallReply',
  'channelType', 'ranging', 'roaming', 'channelRanging', 'maxVolume', 'slot', 'aprsType', 'zone', 'timedRoaming', 'aprsSettings', 'mute',
  'toneSettings', null, 'bluetooth', 'gps', 'channelName', 'toneScan', 'aprsSend', 'aprsInfo', 'gpsRoaming', 'dimShut', 'satellite', 'analogSquelch',
] as const
const FUNCTION_VALUES = options(FUNCTIONS.flatMap((name, code) => (name === null ? [] : [[code, message(`anytone/d878uvii:function.${name}`)] as const])))
const BUTTONS = ['pf1', 'pf2', 'pf3', 'p1', 'p2']

const TIME_ZONES = indexed(
  Array.from({ length: 51 }, (_, i) => {
    const minutes = Math.abs(i - 24) * 30
    return `UTC${i < 24 ? '−' : '+'}${Math.floor(minutes / 60)}:${minutes % 60 === 0 ? '00' : '30'}`
  }),
)

const DCS_INVERTED = 512
const dcs = (code: number): string => `D${code.toString(8).padStart(3, '0')}`

export const DIGITAL_APRS = Array.from({ length: 8 }, (_, i) => ({
  number: i + 1,
  channel: APRS + 0x40 + i * 2,
  id: APRS + 0x50 + i * 4,
  type: APRS + 0x70 + i,
  slot: APRS + 0x79 + i,
}))

/** Five tones, each with its frequency and duration; 0 Hz is a pause. */
const melody = (group: string, address: number): MenuSetting[] =>
  Array.from({ length: 5 }, (_, i) => [
    labelled(`${group}Hz${i + 1}`, `toneHz${i + 1}`, group, word(address + i * 2), { kind: 'number', min: 0, max: 5_000, unit: 'Hz' }),
    { ...labelled(`${group}Time${i + 1}`, `toneTime${i + 1}`, group, word(address + 10 + i * 2), { kind: 'number', min: 0, max: 500, unit: '× 10 ms' }), note: UNCHECKED },
  ]).flat()

const RESPONSE = named('none', 'tone', 'toneAndAnswer')
const SECONDS: MenuValues = { kind: 'number', min: 0, max: 255, unit: 's' }
const TENS: MenuValues = { kind: 'number', min: 0, max: 255, unit: '× 10 ms' }
const INTERVAL = options([...DTMF_DIGITS].flatMap((digit, code) => (code < 10 ? [] : [[code, digit] as const])))
const TENTHS = options(Array.from({ length: 96 }, (_, i) => [i + 5, `${((i + 5) / 10).toFixed(1)} s`] as const))
const ALARM_ACTIONS = named('alarmHere', 'alarmBackground', 'alarmSilent', 'alarmBoth')

/** All the settings but the ones whose options depend on the image. */
export const MENU_SETTINGS: readonly MenuSetting[] = [
  setting('bootDisplay', 'startup', GENERAL + 0x06, named('default', 'customText', 'customImage')),
  setting('startupTone', 'startup', GENERAL + 0x39, ON_OFF),
  setting('lastCallerAtBoot', 'startup', GENERAL + 0xc2, ON_OFF),
  setting('bootPassword', 'startup', GENERAL + 0x07, ON_OFF),
  setting('gpsTest', 'startup', GENERAL + 0xeb, ON_OFF),
  setting('bootReset', 'startup', GENERAL + 0xec, ON_OFF),
  setting('bootChannel', 'startup', GENERAL + 0xd7, ON_OFF),
  ...['A', 'B'].map((side, i) => setting(`bootChannel${side}`, 'startup', GENERAL + 0xda + i, options([[NONE, option('vfo')], ...steps(0, 249, '', 1, 1)]))),

  setting('language', 'general', GENERAL + 0x05, named('english', 'german')),
  setting('uiMode', 'general', GENERAL + 0x34, named('amateur', 'professional')),
  setting('workModeA', 'general', GENERAL + 0x15, WORK_MODE),
  setting('workModeB', 'general', GENERAL + 0x16, WORK_MODE),
  setting('mainChannel', 'general', GENERAL + 0x2c, indexed(['A', 'B'])),
  setting('subChannel', 'general', GENERAL + 0x2d, ON_OFF),
  setting('answerSub', 'general', GENERAL + 0x6e, ON_OFF),
  setting('vfoStep', 'general', GENERAL + 0x08, indexed(['2.5', '5', '6.25', '8.33', '10', '12.5', '20', '25', '30', '50'].map((khz) => `${khz} kHz`))),
  setting('vfoScan', 'general', GENERAL + 0x0e, named('scanTime', 'scanCarrier', 'scanStop')),
  setting('timeout', 'general', GENERAL + 0x04, orOff(steps(1, 8, ' s', 30))),
  setting('timeoutWarning', 'general', MORE + 0x3b, ON_OFF),
  setting('txPowerControl', 'general', MORE + 0x3c, ON_OFF),

  setting('squelchA', 'analog', GENERAL + 0x09, SQUELCH),
  setting('squelchB', 'analog', GENERAL + 0x0a, SQUELCH),
  setting('toneBurst', 'analog', GENERAL + 0x2e, indexed(['1000 Hz', '1450 Hz', '1750 Hz', '2100 Hz'])),
  setting('tailType', 'analog', GENERAL + 0x17, indexed(['OFF', option('silent'), '120°', '180°', '240°'])),
  setting('tailTone', 'analog', GENERAL + 0x18, indexed(['OFF', '55.2 Hz', '259.2 Hz'])),
  setting('tailTime', 'analog', MORE + 0x36, range(1, 100, ' ms', 10), UNCHECKED),
  setting('analogMicGain', 'analog', MORE + 0x43, LEVELS),
  setting('analogHold', 'analog', GENERAL + 0x50, range(0, 30, ' s')),
  setting('sendOwnId', 'analog', GENERAL + 0xd5, ON_OFF),
  setting('broadcastMode', 'analog', GENERAL + 0x1e, WORK_MODE),
  setting('broadcastMonitor', 'analog', GENERAL + 0x2b, ON_OFF),

  setting('autoOff', 'power', GENERAL + 0x03, indexed(['OFF', '10 min', '30 min', '60 min', '120 min'])),
  setting('autoOffKept', 'power', MORE + 0x3f, ON_OFF, UNCHECKED),
  setting('powerSave', 'power', GENERAL + 0x0b, indexed(['OFF', '1 : 1', '2 : 1'])),

  setting('voxLevel', 'vox', GENERAL + 0x0c, orOff(steps(1, 3, ''))),
  setting('voxDelay', 'vox', GENERAL + 0x0d, indexed(Array.from({ length: 26 }, (_, i) => `${((i + 5) / 10).toFixed(1)} s`))),
  setting('voxSource', 'vox', GENERAL + 0x33, named('internal', 'external', 'both')),

  setting('recording', 'recording', GENERAL + 0x22, ON_OFF),
  setting('recordingTone', 'recording', GENERAL + 0xb4, ON_OFF),

  setting('displayMode', 'display', GENERAL + 0x01, named('channelName', 'frequency')),
  setting('channelNumber', 'display', GENERAL + 0xb8, named('numberTotal', 'numberInZone')),
  setting('channelType', 'display', at(MORE + 0x40, 0, 1), ON_OFF),
  setting('timeSlot', 'display', at(MORE + 0x40, 1, 1), ON_OFF),
  setting('colorCode', 'display', at(MORE + 0x40, 2, 1), ON_OFF),
  setting('currentContact', 'display', GENERAL + 0xb9, ON_OFF),
  setting('lastCaller', 'display', GENERAL + 0x4d, offOr('dmrId', 'callsign', 'both')),
  setting('keepLastCaller', 'display', GENERAL + 0xe3, ON_OFF),
  setting('callDisplay', 'display', GENERAL + 0xaf, offOr('callsign', 'name')),
  setting('clock', 'display', GENERAL + 0x51, ON_OFF),
  setting('volumeBar', 'display', GENERAL + 0x47, ON_OFF),
  setting('menuSeparator', 'display', GENERAL + 0xe2, ON_OFF),
  setting('menuExit', 'display', GENERAL + 0x37, range(0, 11, ' s', 5, 5)),

  setting('callsignColor', 'colors', GENERAL + 0xbc, COLORS),
  setting('channelColorA', 'colors', GENERAL + 0xe4, COLORS),
  setting('channelColorB', 'colors', MORE + 0x39, COLORS),
  setting('zoneColorA', 'colors', MORE + 0x3d, COLORS),
  setting('zoneColorB', 'colors', MORE + 0x3e, COLORS),
  setting('standbyColor', 'colors', GENERAL + 0xc0, named('white', 'black', 'orange', 'red', 'yellow', 'green', 'turquoise', 'blue')),
  setting('standbyImage', 'colors', GENERAL + 0xc1, named('default', 'custom1', 'custom2')),

  setting('brightness', 'backlight', GENERAL + 0x26, LEVELS),
  setting(
    'backlight',
    'backlight',
    GENERAL + 0x27,
    indexed([option('alwaysOn'), '5 s', '10 s', '15 s', '20 s', '25 s', '30 s', '1 min', '2 min', '3 min', '4 min', '5 min', '15 min', '30 min', '45 min', '60 min']),
  ),
  setting('backlightTx', 'backlight', GENERAL + 0xe1, orOff(steps(1, 30, ' s'))),
  setting('backlightRx', 'backlight', GENERAL + 0xe6, options([[0, option('alwaysOn')], ...steps(1, 30, ' s')])),

  setting('keyTone', 'tones', GENERAL + 0x00, ON_OFF),
  setting('keyToneVolume', 'tones', GENERAL + 0xbb, options([[0, option('adjustable')], ...steps(1, 15, '')])),
  setting('messageAlert', 'tones', GENERAL + 0x29, ON_OFF),
  setting('callAlert', 'tones', GENERAL + 0x2f, ON_OFF),
  setting('talkPermit', 'tones', GENERAL + 0x31, offOr('digital', 'analog', 'both')),
  setting('callResetTone', 'tones', GENERAL + 0x32, ON_OFF),
  setting('dmrFreeTone', 'tones', GENERAL + 0x36, offOr('type1', 'type2', 'type3')),
  setting('analogFreeTone', 'tones', MORE + 0x41, ON_OFF),

  setting('maxVolume', 'volume', GENERAL + 0x3b, VOLUME),
  setting('maxHeadphones', 'volume', GENERAL + 0x52, VOLUME),
  setting('enhancedAudio', 'volume', GENERAL + 0x57, ON_OFF),
  setting('muteTime', 'volume', GENERAL + 0xe9, range(0, 255, ' min', 1, 1)),

  ...melody('melodyCall', GENERAL + 0x72),
  ...melody('melodyIdle', GENERAL + 0x86),
  ...melody('melodyReset', GENERAL + 0x9a),
  ...melody('melodyCallEnd', MORE + 0x46),
  ...melody('melodyAllCall', MORE + 0x5a),

  ...BUTTONS.map((button, i) => setting(`${button}Short`, 'shortPress', GENERAL + 0x10 + i, FUNCTION_VALUES)),
  ...BUTTONS.map((button, i) => setting(`${button}Long`, 'longPress', GENERAL + 0x41 + i, FUNCTION_VALUES)),
  setting('longPressTime', 'longPress', GENERAL + 0x46, range(0, 4, ' s', 1, 1)),
  setting('autoLock', 'keyLock', GENERAL + 0x02, ON_OFF),
  setting('lockKnob', 'keyLock', at(GENERAL + 0xbe, 0, 1), ON_OFF),
  setting('lockKeyboard', 'keyLock', at(GENERAL + 0xbe, 1, 1), ON_OFF),
  setting('lockSide', 'keyLock', at(GENERAL + 0xbe, 3, 1), ON_OFF),
  setting('lockForced', 'keyLock', at(GENERAL + 0xbe, 4, 1), ON_OFF),

  setting('groupHang', 'calls', GENERAL + 0x19, HANG_TIME),
  setting('privateHang', 'calls', GENERAL + 0x1a, HANG_TIME),
  setting('dialGroupHang', 'calls', MORE + 0x37, HANG_TIME),
  setting('dialPrivateHang', 'calls', MORE + 0x38, HANG_TIME),
  setting('preamble', 'calls', GENERAL + 0x1c, range(0, 40, ' ms', 60)),
  setting('headerRepeats', 'calls', MORE + 0x6e, range(2, 8, ''), UNCHECKED),
  setting('dmrMicGain', 'calls', GENERAL + 0x0f, LEVELS),
  setting('filterOwnId', 'calls', GENERAL + 0x38, ON_OFF),
  setting('dmrMonitor', 'monitor', GENERAL + 0x49, offOr('singleSlot', 'doubleSlot')),
  setting('monitorColorCode', 'monitor', GENERAL + 0x4a, named('any', 'same')),
  setting('monitorId', 'monitor', GENERAL + 0x4b, named('any', 'same')),
  setting('monitorHold', 'monitor', GENERAL + 0x4c, ON_OFF),
  setting('remoteKill', 'remote', GENERAL + 0x3c, ON_OFF),
  setting('remoteMonitor', 'remote', GENERAL + 0x3e, ON_OFF),
  setting('aliasSource', 'talkerAlias', MORE + 0x1e, offOr('contact', 'overTheAir')),
  setting('aliasEncoding', 'talkerAlias', MORE + 0x1f, indexed(['ISO 7 bit', 'ISO 8 bit', 'Unicode']), UNCHECKED),
  setting('messageFormat', 'messages', GENERAL + 0xc3, indexed(['Motorola', 'Hytera', 'DMR'])),

  setting('encryptionType', 'encryption', MORE + 0x3a, named('basic', 'extended')),
  setting('primaryId', 'primaryId', bcd(PRIMARY_ID), { kind: 'number', min: 0, max: MAX_DMR_ID, unit: '' }),
  setting('primaryIdUsed', 'primaryId', PRIMARY_ID + 4, ON_OFF),

  setting('gps', 'gps', GENERAL + 0x28, ON_OFF),
  setting('gpsMode', 'gps', MORE + 0x35, indexed(['GPS', 'BDS', 'GPS + BDS', 'GLONASS', 'GPS + GLONASS', 'BDS + GLONASS', 'GPS + BDS + GLONASS'])),
  setting('gpsRoaming', 'gps', MORE + 0x44, ON_OFF),
  setting('timeZone', 'gps', GENERAL + 0x30, TIME_ZONES),
  setting('units', 'gps', GENERAL + 0xbd, named('metric', 'imperial')),
  setting('rangingInterval', 'gps', GENERAL + 0xb5, { kind: 'number', min: 5, max: 255, unit: 's' }),

  setting('bluetooth', 'bluetooth', GENERAL + 0xb1, ON_OFF),
  setting('btInternalMic', 'bluetooth', GENERAL + 0xb2, ON_OFF),
  setting('btInternalSpeaker', 'bluetooth', GENERAL + 0xb3, ON_OFF),
  setting('btMicGain', 'bluetooth', GENERAL + 0xb6, LEVELS),
  setting('btSpeakerGain', 'bluetooth', GENERAL + 0xb7, LEVELS),
  setting('btHold', 'bluetooth', GENERAL + 0xed, options([[0, 'OFF'], ...steps(1, 30, ' s'), [31, '60 s'], [32, '120 s'], [33, option('infinite')]]), UNCHECKED),
  setting('btRxDelay', 'bluetooth', GENERAL + 0xee, indexed(Array.from({ length: 11 }, (_, i) => `${((i + 1) / 2).toFixed(1)} s`)), UNCHECKED),
  setting('btPttLatch', 'bluetooth', MORE + 0x21, ON_OFF),
  setting('btPttSleep', 'bluetooth', MORE + 0x34, options([[0, option('infinite')], ...steps(1, 4, ' min')])),

  setting('autoRepeaterA', 'autoRepeater', GENERAL + 0x48, DIRECTION),
  setting('autoRepeaterB', 'autoRepeater', GENERAL + 0xd4, DIRECTION),
  setting('repeaterCheck', 'repeaterCheck', GENERAL + 0xdd, ON_OFF),
  setting('checkInterval', 'repeaterCheck', GENERAL + 0xde, range(0, 9, ' s', 5, 5)),
  setting('checkRetries', 'repeaterCheck', GENERAL + 0xdf, range(0, 2, '', 1, 3)),
  setting('outOfRange', 'repeaterCheck', GENERAL + 0xe5, offOr('tone', 'voice')),
  setting('outOfRangeCount', 'repeaterCheck', GENERAL + 0xea, range(0, 9, '', 1, 1)),
  setting('autoRoaming', 'autoRoaming', GENERAL + 0xe7, ON_OFF),
  setting('roamingStart', 'autoRoaming', GENERAL + 0xe0, named('periodic', 'outOfRange')),
  setting('roamingPeriod', 'autoRoaming', GENERAL + 0xba, range(0, 255, ' min', 1, 1)),
  setting('roamingDelay', 'autoRoaming', GENERAL + 0xbf, range(0, 30, ' s')),

  setting('aprsSsid', 'aprs', APRS + 0x23, SSID),
  setting('aprsDestinationSsid', 'aprs', APRS + 0x1c, SSID),
  setting('aprsManual', 'aprs', APRS + 0x0a, orOff(steps(1, 255, ' s'))),
  setting('aprsAutomatic', 'aprs', APRS + 0x0b, orOff(steps(1, 255, ' s', 30))),
  setting('aprsLocation', 'aprs', APRS + 0x0d, options([[0, 'GPS'], ...Array.from({ length: 8 }, (_, i) => [i + 1, option(`location${i + 1}`)] as const)])),
  setting('aprsAltitude', 'aprs', word(APRS + 0xa6), { kind: 'number', min: 0, max: 0xffff, unit: 'ft' }),
  setting('aprsDisplayTime', 'aprs', APRS + 0x82, options([...steps(0, 12, ' s', 1, 3), [13, option('infinite')]])),
  setting('aprsPower', 'aprsAnalog', APRS + 0x3b, indexed(['low', 'mid', 'high', 'turbo'].map((power) => message(`anytone/d878uvii:power.${power}`)))),
  setting('aprsWidth', 'aprsAnalog', APRS + 0xaa, indexed(['12.5 kHz', '25 kHz'])),
  setting('aprsDelay', 'aprsAnalog', APRS + 0x05, range(0, 255, ' ms', 20)),
  setting('aprsPrewave', 'aprsAnalog', APRS + 0x3c, range(0, 255, ' ms', 10)),
  setting('aprsToneType', 'aprsAnalog', APRS + 0x06, indexed(['OFF', 'CTCSS', 'DCS'])),
  setting('aprsCtcss', 'aprsAnalog', APRS + 0x07, indexed(TONES_HZ.map((hz) => `${hz.toFixed(1)} Hz`))),
  setting('aprsDcs', 'aprsAnalog', word(APRS + 0x08), options([...DCS.map((code) => [code, `${dcs(code)}N`] as const), ...DCS.map((code) => [code + DCS_INVERTED, `${dcs(code)}I`] as const)])),
  setting('aprsMonitor', 'aprsAnalog', APRS + 0x0c, ON_OFF),
  setting('aprsPassAll', 'aprsReceive', APRS + 0xab, ON_OFF),
  ...['aprsPositions', 'aprsMicE', 'aprsObjects', 'aprsItems', 'aprsMessages', 'aprsWeather', 'aprsNmea', 'aprsStatus'].map((id, bit) =>
    setting(id, 'aprsReceive', at(APRS + 0xa8, bit, 1), ON_OFF),
  ),
  setting('aprsOther', 'aprsReceive', at(APRS + 0xa9, 0, 1), ON_OFF),
  setting('aprsRoaming', 'aprsDigital', APRS + 0x78, ON_OFF),
  setting('aprsRepeaterDelay', 'aprsDigital', APRS + 0x81, range(0, 10, ' ms', 100)),
  setting('aprsDmrReceive', 'aprsDigital', GENERAL + 0x3f, ON_OFF),
  setting('aprsDmrText', 'aprsDigital', GENERAL + 0x53, ON_OFF, UNCHECKED),
  ...DIGITAL_APRS.flatMap(({ number, id, type, slot }) => [
    labelled(`digital${number}Id`, 'digitalId', `digital${number}`, bcd(id), { kind: 'number', min: 0, max: MAX_DMR_ID, unit: '' }),
    labelled(`digital${number}Type`, 'digitalType', `digital${number}`, at(type), named('private', 'group', 'all')),
    labelled(`digital${number}Slot`, 'digitalSlot', `digital${number}`, at(slot), indexed([option('channelSlot'), 'TS1', 'TS2'])),
  ]),

  setting('dtmfInterval', 'dtmf', DTMF, INTERVAL),
  setting('dtmfGroup', 'dtmf', DTMF + 0x01, INTERVAL),
  setting('dtmfResponse', 'dtmf', DTMF + 0x02, RESPONSE),
  setting('dtmfPretime', 'dtmf', DTMF + 0x03, TENS),
  setting('dtmfFirstDigit', 'dtmf', DTMF + 0x04, TENS),
  setting('dtmfReset', 'dtmf', DTMF + 0x05, SECONDS),
  setting('dtmfAfterCode', 'dtmf', DTMF + 0x0a, TENS),
  setting('dtmfPttPause', 'dtmf', DTMF + 0x0b, orOff(steps(5, 75, ' s'))),
  setting('dtmfPttId', 'dtmf', DTMF + 0x0c, ON_OFF),
  setting('dtmfDPause', 'dtmf', DTMF + 0x0d, orOff(steps(1, 16, ' s'))),
  setting('dtmfSideTone', 'dtmf', DTMF + 0x09, ON_OFF, UNCHECKED),

  setting('twoToneFirst', 'twoTone', TWO_TONE + 0x09, TENTHS),
  setting('twoToneSecond', 'twoTone', TWO_TONE + 0x0a, TENTHS),
  setting('twoToneLong', 'twoTone', TWO_TONE + 0x0b, TENTHS),
  setting('twoToneGap', 'twoTone', TWO_TONE + 0x0c, range(0, 20, ' ms', 100)),
  setting('twoToneReset', 'twoTone', TWO_TONE + 0x0d, SECONDS),
  setting('twoToneSideTone', 'twoTone', TWO_TONE + 0x0e, ON_OFF),

  setting('fiveToneResponse', 'fiveTone', FIVE_TONE + 0x21, RESPONSE),
  setting('fiveToneAfterCode', 'fiveTone', FIVE_TONE + 0x2c, TENS),
  setting('fiveTonePttPause', 'fiveTone', FIVE_TONE + 0x2d, orOff(steps(5, 75, ' s'))),
  setting('fiveToneReset', 'fiveTone', FIVE_TONE + 0x2e, SECONDS, UNCHECKED),
  setting('fiveToneFirstDigit', 'fiveTone', FIVE_TONE + 0x2f, TENS),
  setting('fiveToneSideTone', 'fiveTone', FIVE_TONE + 0x30, ON_OFF),
  setting('fiveToneStopCode', 'fiveTone', FIVE_TONE + 0x32, indexed(['OFF', 'B', 'C', 'D', 'F'])),
  setting('fiveToneStopTime', 'fiveTone', FIVE_TONE + 0x33, TENS),
  setting('fiveToneDecodeTime', 'fiveTone', FIVE_TONE + 0x34, TENS),
  setting('fiveToneAfterStop', 'fiveTone', FIVE_TONE + 0x35, TENS),
  setting('fiveTonePretime', 'fiveTone', FIVE_TONE + 0x36, TENS),

  setting('analogAlarm', 'alarmAnalog', ALARM, ALARM_ACTIONS, UNCHECKED),
  setting('analogAlarmTime', 'alarmAnalog', ALARM + 0x03, SECONDS, UNCHECKED),
  setting('analogAlarmTx', 'alarmAnalog', ALARM + 0x04, SECONDS, UNCHECKED),
  setting('analogAlarmRx', 'alarmAnalog', ALARM + 0x05, SECONDS, UNCHECKED),
  setting('analogAlarmOn', 'alarmAnalog', ALARM + 0x08, named('currentChannel', 'chosenChannel'), UNCHECKED),
  setting('analogAlarmCycles', 'alarmAnalog', ALARM + 0x09, options([[0, option('continuous')], ...steps(1, 255, '')]), UNCHECKED),
  setting('digitalAlarm', 'alarmDigital', ALARM + 0x0a, ALARM_ACTIONS),
  setting('digitalAlarmTime', 'alarmDigital', ALARM + 0x0b, SECONDS, UNCHECKED),
  setting('digitalAlarmTx', 'alarmDigital', ALARM + 0x0c, SECONDS, UNCHECKED),
  setting('digitalAlarmRx', 'alarmDigital', ALARM + 0x0d, SECONDS, UNCHECKED),
  setting('digitalAlarmOn', 'alarmDigital', ALARM + 0x10, named('chosenChannel', 'currentChannel'), UNCHECKED),
  setting('digitalAlarmCycles', 'alarmDigital', ALARM + 0x11, options([[0, option('continuous')], ...steps(1, 255, '')]), UNCHECKED),
  setting('alarmCallType', 'alarmDigital', ALARM_CALL, named('private', 'group', 'all')),
  setting('alarmCallId', 'alarmDigital', bcd(ALARM_CALL + 0x23), { kind: 'number', min: 0, max: MAX_DMR_ID, unit: '' }),
  setting('alarmReceive', 'alarmDigital', ALARM + 0x15, ON_OFF),
  setting('loneWorkerAnswer', 'loneWorker', ALARM + 0x12, range(0, 255, ' min', 1, 1), UNCHECKED),
  setting('loneWorkerWarning', 'loneWorker', ALARM + 0x13, range(0, 255, ' s', 1, 1), UNCHECKED),
  setting('loneWorkerWith', 'loneWorker', ALARM + 0x14, named('key', 'voice')),
  setting('manDown', 'manDown', GENERAL + 0x24, ON_OFF),
  setting('manDownDelay', 'manDown', GENERAL + 0x4f, SECONDS),
]

/** Where the settings name a zone, in the same order as below, and what each holds for none. */
export const ZONE_REFERENCES = [GENERAL + 0x1f, GENERAL + 0x20, GENERAL + 0xd8, GENERAL + 0xd9, GENERAL + 0x6f, GENERAL + 0x70] as const
export const ROAMING_REFERENCE = GENERAL + 0xdc

const numbered = (names: ReadonlyMap<number, string>): [number, Label][] => [...names].map(([place, name]) => [place, `${place + 1} - ${name}`])

const alarmCodes = (image: D878Image) => codeOptions(image, byteAt(bytesAt(image, ALARM + 0x01, 1), 0) === 2 ? 'fiveTone' : 'dtmf')

const offsetSettings = (image: D878Image): MenuSetting[] => {
  const offsets = options([[NONE, 'OFF'], ...offsetOptions(image)])
  const [uhfA, vhfA, uhfB, vhfB] = OFFSET_REFERENCES
  const offset = (id: string, address: number) => menuSetting(id, 'anytone/d878uvii:group.autoRepeater', `anytone/d878uvii:offsetMenu.${id}`, at(address), offsets)
  return [offset('offsetVhfA', vhfA), offset('offsetUhfA', uhfA), offset('offsetVhfB', vhfB), offset('offsetUhfB', uhfB)]
}

/** The settings of a part, in order; some offer the zones and the channels of the image. */
export const settingsOf = (image: D878Image, part: SettingsPartId): MenuSetting[] => {
  const zones = numbered(readNames(image, ZONES))
  const orNone = options([[NONE, 'OFF'], ...zones])
  const [zoneA, zoneB, bootA, bootB, priorityA, priorityB] = ZONE_REFERENCES
  const channels = part === 'aprs' || part === 'alarm' ? numbered(readNames(image, CHANNELS)) : []
  const channel = options([[CURRENT_CHANNEL, option('currentChannel')], [VFO_A, 'VFO A'], [VFO_B, 'VFO B'], ...channels])
  const all = [
    ...DIGITAL_APRS.map((entry) =>
      menuSetting(`digital${entry.number}Channel`, `anytone/d878uvii:group.digital${entry.number}`, 'anytone/d878uvii:menu.digitalChannel', word(entry.channel), channel),
    ),
    ...MENU_SETTINGS,
    ...offsetSettings(image),
    menuSetting('alarmCodeType', 'anytone/d878uvii:group.alarmAnalog', 'anytone/d878uvii:menu.alarmCodeType', at(ALARM + 0x01), indexed(['OFF', 'DTMF', '5-tone'])),
    menuSetting('alarmCode', 'anytone/d878uvii:group.alarmAnalog', 'anytone/d878uvii:menu.alarmCode', at(ALARM + 0x02), options(alarmCodes(image))),
    menuSetting('analogAlarmChannel', 'anytone/d878uvii:group.alarmAnalog', 'anytone/d878uvii:menu.alarmChannel', word(ALARM + 0x06), options(channels)),
    menuSetting('digitalAlarmChannel', 'anytone/d878uvii:group.alarmDigital', 'anytone/d878uvii:menu.alarmChannel', word(ALARM + 0x0e), options(channels)),
    menuSetting('bootZoneA', 'anytone/d878uvii:group.startup', 'anytone/d878uvii:menu.bootZoneA', at(bootA), options(zones)),
    menuSetting('bootZoneB', 'anytone/d878uvii:group.startup', 'anytone/d878uvii:menu.bootZoneB', at(bootB), options(zones)),
    menuSetting('zoneA', 'anytone/d878uvii:group.general', 'anytone/d878uvii:menu.zoneA', at(zoneA), options(zones)),
    menuSetting('zoneB', 'anytone/d878uvii:group.general', 'anytone/d878uvii:menu.zoneB', at(zoneB), options(zones)),
    menuSetting('priorityZoneA', 'anytone/d878uvii:group.general', 'anytone/d878uvii:menu.priorityZoneA', at(priorityA), orNone),
    menuSetting('priorityZoneB', 'anytone/d878uvii:group.general', 'anytone/d878uvii:menu.priorityZoneB', at(priorityB), orNone),
    menuSetting('roamingZone', 'anytone/d878uvii:group.autoRoaming', 'anytone/d878uvii:menu.roamingZone', at(ROAMING_REFERENCE), options(numbered(readNames(image, ROAMING_ZONES)))),
  ]
  return GROUPS[part].flatMap((group: string) => all.filter((s) => s.group === `anytone/d878uvii:group.${group}`))
}

const ascii = (id: string, address: number, length: number, max: number, character: TextSetting['character']): TextSetting =>
  asciiText(id, message(`anytone/d878uvii:text.${id}`), offsetOf(address, length), length, max, character)

const aprsFrequency = (number: number, address: number): TextSetting => ({
  id: `aprsFrequency${number}`,
  label: message('anytone/d878uvii:text.aprsFrequency', { number }),
  offset: offsetOf(address, 4),
  length: 4,
  max: 9,
  character: decimal,
  decode: (field) => formatMhz((readBcd(field, 0) ?? 0) * 10),
  encode: (text) => {
    const hz = parseMhz(text)
    return !hz.ok ? hz : isFrequency(hz.value) ? ok(bcdBytes(hz.value / 10)) : fail('anytone/d878uvii:error.frequency')
  },
})

const degrees = (id: 'aprsLatitude' | 'aprsLongitude', number: number, address: number, step: number, limit: number): TextSetting => ({
  id: `${id}${number}`,
  label: message(`anytone/d878uvii:text.${id}`, { number }),
  offset: offsetOf(address, 3 * step + 1),
  length: 4,
  step,
  max: 9,
  character: latitudeOrLongitude,
  decode: degreesText,
  encode: (text) => encodeDegrees(text, limit),
})

const megahertz = (id: string, address: number, decode: (field: Uint8Array) => number, encode: (hz: number) => number[], valid: (hz: number) => boolean, error: string): TextSetting => ({
  id,
  label: message(`anytone/d878uvii:text.${id}`),
  offset: offsetOf(address, 4),
  length: 4,
  max: 9,
  character: decimal,
  decode: (field) => formatMhz(decode(field)),
  encode: (text) => {
    const hz = parseMhz(text)
    return !hz.ok ? hz : valid(hz.value) ? ok(encode(hz.value)) : fail(error)
  },
})
/** An end of a range, in units of 10 Hz. */
const limit = (id: string, address: number): TextSetting =>
  megahertz(id, address, (field) => readNumber(field, 0, 4) * 10, (hz) => numberBytes(hz / 10, 4), isFrequency, 'anytone/d878uvii:error.frequency')

const dtmf = (id: string, address: number, length: number): TextSetting => ({
  id,
  label: message(`anytone/d878uvii:text.${id}`),
  hint: message('anytone/d878uvii:text.dtmfHint', { max: length }),
  offset: offsetOf(address, length),
  length,
  max: length,
  character: digitOf(DTMF_DIGITS),
  decode: (field) => decodeDigits(field, DTMF_DIGITS),
  encode: (text) => ok(encodeDigits(text, DTMF_DIGITS, length, 0xff)),
})

const TEXTS: Partial<Record<SettingsPartId, readonly TextSetting[]>> = {
  startup: [
    ascii('startup1', STARTUP_TEXT, 16, 14, printable),
    ascii('startup2', STARTUP_TEXT + 0x10, 16, 14, printable),
    ascii('startupPassword', STARTUP_TEXT + 0x20, 8, 8, (c) => (/^\d$/.test(c) ? c : null)),
  ],
  radio: [
    limit('scanVhfFrom', GENERAL + 0x60),
    limit('scanVhfTo', GENERAL + 0x64),
    limit('scanUhfFrom', GENERAL + 0x58),
    limit('scanUhfTo', GENERAL + 0x5c),
    megahertz('broadcastFrequency', FM_VFO, readFm, fmBytes, isFm, 'anytone/d878uvii:error.fm'),
  ],
  dmr: [ascii('primaryIdName', PRIMARY_ID + 5, 27, 26, printable)],
  repeaters: [
    ...(['A', 'B'] as const).flatMap((side) => {
      const start = side === 'A' ? GENERAL + 0xc4 : MORE + 0x24
      return [limit(`shiftVhfFrom${side}`, start), limit(`shiftVhfTo${side}`, start + 4), limit(`shiftUhfFrom${side}`, start + 8), limit(`shiftUhfTo${side}`, start + 12)]
    }),
  ],
  signalling: [
    dtmf('dtmfOwn', DTMF + 0x06, 3),
    dtmf('dtmfStart', DTMF + 0x10, 16),
    dtmf('dtmfEnd', DTMF + 0x20, 16),
    dtmf('dtmfKill', DTMF + 0x30, 16),
    dtmf('dtmfStun', DTMF + 0x40, 16),
  ],
  aprs: [
    ascii('aprsCallsign', APRS + 0x1d, 6, 6, callsign),
    ascii('aprsDestination', APRS + 0x16, 6, 6, callsign),
    ascii('aprsSymbolTable', APRS + 0x39, 1, 1, aprsSymbol),
    ascii('aprsSymbol', APRS + 0x3a, 1, 1, aprsSymbol),
    // shortcut: 20 characters, the radio continues a longer path at 0x2501083; when someone needs one.
    ascii('aprsPath', APRS + 0x24, 21, 20, printable),
    ascii('aprsText', APRS + 0x200, 61, 60, printable),
    ascii('aprsDigitalText', DMR_TEXT, 33, 32, printable),
    // The radio also holds 144.640 MHz at 0x25010C8, whose use is not known.
    aprsFrequency(1, APRS + 0x01),
    ...Array.from({ length: 7 }, (_, i) => aprsFrequency(i + 2, APRS + 0xac + i * 4)),
    ...Array.from({ length: 8 }, (_, i) => [
      degrees('aprsLatitude', i + 1, i === 0 ? APRS + 0x0e : APRS + 0xcd + i - 1, i === 0 ? 1 : 7, 90),
      degrees('aprsLongitude', i + 1, i === 0 ? APRS + 0x12 : APRS + 0xe9 + i - 1, i === 0 ? 1 : 7, 180),
    ]).flat(),
  ],
}
export const textsOf = (part: SettingsPartId): readonly TextSetting[] => TEXTS[part] ?? []

/** The channel that each digital APRS uses, or one of the codes in place of it. */
export const aprsChannels = (image: D878Image): number[] => DIGITAL_APRS.map(({ channel }) => readNumber(bytesAt(image, channel, 2), 0, 2))
