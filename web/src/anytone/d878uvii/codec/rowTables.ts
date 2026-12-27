// The tables of small records: encryption keys, hot keys, offsets of the repeaters, APRS filters, places of the GPS
// roaming, FM stations and signalling. Others refer to a record by its place, so none ever moves.

import { formatMhz } from '../../../codec/frequency'
import { message, ok, type Label } from '../../../codec/result'
import { callsign } from '../../../codec/settings'
import { bcdBytes, byteAt, bytesAt, numberBytes, patchImage, readBcd, readNumber, type Area, type D878Image } from './image'
import { choice, code, column, decodeDigits, DTMF_DIGITS, HEX_DIGITS, hertz, hexBytes, key, megahertz, named, number, packed, text, type Cell, type RowTable, type TextCell } from './rows'
import { degreesText, encodeDegrees, latitudeOrLongitude } from './position'
import { CHANNELS, isUsed, readNames, ROAMING_ZONES, setUsed, TALK_GROUPS, usedPlaces, type Table } from './tables'

const option = (name: string): Label => message(`anytone/d878uvii:option.${name}`)
const OFF_ON = named(['OFF', 'ON'])
const range = (count: number): number[] => Array.from({ length: count }, (_, place) => place)

type Bits = Pick<Table, 'count' | 'inUse' | 'usedBit'>
/** Records at a fixed distance, with a bit for each that tells whether it is in use; `empty` fills one not in use. */
const inBits = (bits: Bits, record: Area, blank: (place: number, random: Uint8Array) => ArrayLike<number>, empty: 0 | 0xff) => {
  const [start, step] = record
  return {
    count: bits.count,
    used: (image: D878Image) => usedPlaces(image, bits),
    add: (image: D878Image, place: number, random: Uint8Array) => setUsed(patchImage(image, [[start + place * step, blank(place, random)]]), bits, place, true),
    remove: (image: D878Image, place: number) => setUsed(patchImage(image, [[start + place * step, new Uint8Array(step).fill(empty)]]), bits, place, false),
  }
}
/** Records in use while they hold something. */
const byContent = (count: number, record: Area, blank: ArrayLike<number>, empty: 0 | 0xff, inUse: (record: Uint8Array) => boolean) => {
  const [start, step] = record
  return {
    count,
    used: (image: D878Image) => range(count).filter((place) => inUse(bytesAt(image, start + place * step, step))),
    add: (image: D878Image, place: number) => patchImage(image, [[start + place * step, blank]]),
    remove: (image: D878Image, place: number) => patchImage(image, [[start + place * step, new Uint8Array(step).fill(empty)]]),
  }
}

/** Where a channel tells its keys: the place of each plus 1, or 0 for none. */
export const CHANNEL_KEYS = { basic: 0x3a, aes: 0x22, arc4: 0x3d } as const
const keysOfChannels = (kind: keyof typeof CHANNEL_KEYS) => (image: D878Image): ReadonlySet<number> =>
  new Set(usedPlaces(image, CHANNELS).map((place) => byteAt(bytesAt(image, CHANNELS.record(place) + CHANNEL_KEYS[kind], 1), 0) - 1))

const BASIC_ID = (place: number): number => 0x24c1700 + place * 2
const BASIC_KEY = (place: number): number => 0x24c1810 + place * 0x28
const isBasic = (image: D878Image, place: number): boolean => [BASIC_ID(place), BASIC_KEY(place)].some((at) => readNumber(bytesAt(image, at, 2), 0, 2) !== 0xffff)
export const BASIC_KEYS: RowTable = {
  id: 'basicKeys',
  areas: [[0x24c1700, 0x40], [0x24c1800, 0x500]],
  count: 32,
  used: (image) => range(32).filter((place) => isBasic(image, place)),
  cells: (image, place) => [key(image, 'keyId', BASIC_ID(place), 2, [4]), key(image, 'key', BASIC_KEY(place), 2, [4])],
  // FFFF is a key not set.
  add: (image, place, random) => patchImage(image, [[BASIC_ID(place), [0, place + 1]], [BASIC_KEY(place), [byteAt(random, 0) & 0x7f, byteAt(random, 1)]]]),
  remove: (image, place) => patchImage(image, [[BASIC_ID(place), [0xff, 0xff]], [BASIC_KEY(place), [0xff, 0xff]]]),
  kept: keysOfChannels('basic'),
}

const AES: Area = [0x24c4000, 0x40]
export const AES_KEYS: RowTable = {
  id: 'aesKeys',
  areas: [[0x24c4000, 0x4000], [0x24c8000, 0x20]],
  // The first byte is the number of the key.
  ...inBits({ count: 255, inUse: 0x24c8000, usedBit: 1 }, AES, (place, random) => [place + 1, ...random.subarray(0, 32), 0, 64], 0),
  cells: (image, place) => [key(image, 'aesKey', AES[0] + place * AES[1] + 1, 32, [32, 64], AES[0] + place * AES[1] + 0x22)],
  kept: keysOfChannels('aes'),
}

const ARC4: Area = [0x25c0c00, 0x10]
export const ARC4_KEYS: RowTable = {
  id: 'arc4Keys',
  areas: [[0x25c0c00, 0xff0], [0x25c1c00, 0x20]],
  ...inBits({ count: 255, inUse: 0x25c1c00, usedBit: 1 }, ARC4, (place, random) => [place + 1, ...random.subarray(0, 5)], 0),
  cells: (image, place) => [key(image, 'arc4Key', ARC4[0] + place * ARC4[1] + 1, 5, [10])],
  kept: keysOfChannels('arc4'),
}

const NO_CONTACT = 0xffffffff
const HOT_KEY: Area = [0x25c0500, 0x30]
const HOT_KEY_MENU = ['off', 'messages', 'newMessage', 'hotText', 'inbox', 'outbox', 'contacts', 'manualDial', 'callLog', 'dialedCalls', 'receivedCalls', 'missedCalls', 'zone', 'radioSettings', 'channelSettings']
export const HOT_KEYS: RowTable = {
  id: 'hotKeys',
  areas: [[0x25c0500, 18 * 0x30]],
  count: 18,
  used: () => range(18),
  rowName: (place) => (place < 6 ? message('anytone/d878uvii:rows.hotKey', { number: place + 1 }) : message('anytone/d878uvii:rows.functionKey', { key: '0123456789*#'[place - 6] ?? '' })),
  cells: (image, place) => {
    const at = HOT_KEY[0] + place * HOT_KEY[1]
    return [
      choice(image, 'does', at, named([option('call'), option('menu')])),
      choice(image, 'menuEntry', at + 1, named(HOT_KEY_MENU.map((name) => (name === 'off' ? 'OFF' : message(`anytone/d878uvii:hotKeyMenu.${name}`))))),
      choice(image, 'callType', at + 2, named([option('analog'), option('digital')])),
      choice(image, 'digitalCall', at + 3, [[0xff, 'OFF'], ...named(['group', 'private', 'all', 'hotText', 'callTip', 'status'].map(option))]),
      // The place of a talk group, or of an analog quick call.
      number(image, 'contactNumber', at + 4, 4, { min: 1, max: TALK_GROUPS.count, none: NO_CONTACT, by: 1 }),
      number(image, 'messageNumber', at + 8, 1, { min: 1, max: 100, none: 0xff, by: 1 }),
    ]
  },
}
/** The hot keys that call a talk group: where each tells it, and its place. */
export const hotKeyContacts = (image: D878Image): { address: number; talkGroup: number }[] =>
  range(18).flatMap((place) => {
    const address = HOT_KEY[0] + place * HOT_KEY[1]
    const [type, , callType, call] = bytesAt(image, address, 4)
    const talkGroup = readNumber(bytesAt(image, address + 4, 4), 0, 4)
    return type === 0 && callType === 1 && call !== 0xff && talkGroup !== NO_CONTACT ? [{ address: address + 4, talkGroup }] : []
  })

const SIGNALLING = named(['OFF', 'DTMF', '2-tone', '5-tone'])
export const QUICK_CALLS: RowTable = {
  id: 'quickCalls',
  areas: [[0x25c0000, 8]],
  count: 4,
  used: () => range(4),
  cells: (image, place) => [choice(image, 'signalling', 0x25c0000 + place * 2, SIGNALLING), number(image, 'codeNumber', 0x25c0001 + place * 2, 1, { min: 1, max: 128, none: 0xff, by: 1 })],
}

export const STATUS_MESSAGES: RowTable = {
  id: 'statusMessages',
  areas: [[0x25c0100, 0x400], [0x25c0b00, 0x10]],
  ...inBits({ count: 32, inUse: 0x25c0b00, usedBit: 1 }, [0x25c0100, 0x20], (place) => encodeText(`Status ${place + 1}`, 0x20), 0),
  cells: (image, place) => [text(image, 'text', 0x25c0100 + place * 0x20, 0x20)],
}

/** Where the settings name an offset of the repeaters, or 0xFF for none: UHF and VHF on side A, then on side B. */
export const OFFSET_REFERENCES = [0x2500068, 0x2500069, 0x2501422, 0x2501423] as const
const OFFSETS: Area = [0x24c2000, 4]
export const REPEATER_OFFSETS: RowTable = {
  id: 'offsets',
  areas: [[0x24c2000, 1_000]],
  ...byContent(250, OFFSETS, numberBytes(60_000, 4), 0, (record) => record.some((b) => b !== 0)),
  cells: (image, place) => [
    megahertz(image, 'offset', OFFSETS[0] + place * 4, offsetHz(image, place), (hz) => numberBytes(hz / 10, 4), (hz) => hz > 0 && hz < 100_000_000 && hz % 10 === 0, 'anytone/d878uvii:error.offset'),
  ],
  kept: (image) => new Set(OFFSET_REFERENCES.map((address) => byteAt(bytesAt(image, address, 1), 0))),
}
const offsetHz = (image: D878Image, place: number): number => readNumber(bytesAt(image, OFFSETS[0] + place * 4, 4), 0, 4) * 10
/** The offsets to choose from. */
export const offsetOptions = (image: D878Image): [number, Label][] => REPEATER_OFFSETS.used(image).map((place) => [place, `${place + 1} - ${formatMhz(offsetHz(image, place))} MHz`])

const encodeText = (typed: string, length: number, pad = 0): number[] => range(length).map((i) => (i < typed.length ? typed.charCodeAt(i) : pad))

const FILTER: Area = [0x2501800, 8]
export const APRS_FILTERS: RowTable = {
  id: 'aprsFilters',
  areas: [[0x2501800, 0x100]],
  ...byContent(32, FILTER, [1], 0, (record) => record.some((b) => b !== 0 && b !== 0xff)),
  cells: (image, place) => {
    const at = FILTER[0] + place * FILTER[1]
    return [choice(image, 'active', at, OFF_ON), text(image, 'callsign', at + 1, 6, callsign), choice(image, 'ssid', at + 7, [...named(range(16).map(String)), [16, option('any')]])]
  },
}

const PLACE: Area = [0x2504000, 0x20]
const degrees = (image: D878Image, axis: 'latitude' | 'longitude', address: number): TextCell => {
  const value = degreesText(bytesAt(image, address, 4))
  return {
    label: column(axis),
    value,
    max: 9,
    character: latitudeOrLongitude,
    write: (typed) => {
      const field = typed === value ? ok([]) : encodeDegrees(typed, axis === 'latitude' ? 90 : 180)
      return field.ok ? ok(patchImage(image, field.value.length === 0 ? [] : [[address, field.value]])) : field
    },
  }
}
export const GPS_ROAMING: RowTable = {
  id: 'gpsRoaming',
  areas: [[0x2504000, 32 * 0x20]],
  // On, no zone, 0 degrees north and east, 1 km.
  ...byContent(32, PLACE, [1, 0xff, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0xe8, 0x03], 0, (record) => record[0] === 1 || [2, 3, 4, 6, 7, 8, 12, 13].some((i) => (record[i] ?? 0) % 0xff !== 0)),
  cells: (image, place) => {
    const at = PLACE[0] + place * PLACE[1]
    const zones = [...readNames(image, ROAMING_ZONES)].map(([zone, name]) => [zone, `${zone + 1} - ${name}`] as const)
    return [
      choice(image, 'active', at, OFF_ON),
      choice(image, 'roamingZone', at + 1, [[0xff, 'OFF'], ...zones]),
      degrees(image, 'latitude', at + 2),
      degrees(image, 'longitude', at + 6),
      number(image, 'radius', at + 12, 2, { min: 10, max: 0xffff }),
    ]
  },
}
/** The places that name a zone no longer there: none instead. */
export const lostRoamingPlaces = (image: D878Image): [number, number[]][] =>
  GPS_ROAMING.used(image).flatMap((place): [number, number[]][] => {
    const address = PLACE[0] + place * PLACE[1] + 1
    const zone = byteAt(bytesAt(image, address, 1), 0)
    return zone === 0xff || isUsed(image, ROAMING_ZONES, zone) ? [] : [[address, [0xff]]]
  })

const FM_SCANNED: Bits = { count: 100, inUse: 0x2480220, usedBit: 1 }
/** BCD, in units of 100 Hz. */
export const readFm = (field: Uint8Array): number => (readBcd(field, 0) ?? 0) * 100
export const fmBytes = (hz: number): number[] => bcdBytes(hz / 100)
export const isFm = (hz: number): boolean => hz >= 76_000_000 && hz <= 108_000_000 && hz % 10_000 === 0
export const FM_STATIONS: RowTable = {
  id: 'fmStations',
  areas: [[0x2480000, 400], [0x2480210, 0x20]],
  ...inBits({ count: 100, inUse: 0x2480210, usedBit: 1 }, [0x2480000, 4], () => fmBytes(88_000_000), 0xff),
  remove: (image, place) =>
    setUsed(setUsed(patchImage(image, [[0x2480000 + place * 4, [0xff, 0xff, 0xff, 0xff]]]), { count: 100, inUse: 0x2480210, usedBit: 1 }, place, false), FM_SCANNED, place, false),
  cells: (image, place) => [
    megahertz(image, 'frequency', 0x2480000 + place * 4, readFm(bytesAt(image, 0x2480000 + place * 4, 4)), fmBytes, isFm, 'anytone/d878uvii:error.fm'),
    { label: column('scanned'), value: isUsed(image, FM_SCANNED, place) ? 1 : 0, options: OFF_ON, write: (scanned: number) => setUsed(image, FM_SCANNED, place, scanned === 1) },
  ],
}

const CONTACT: Area = [0x2940000, 24]
const CONTACT_ORDER: Area = [0x2900000, 0x80]
const CONTACT_IN_USE = 0x2900100
const analogContacts = (image: D878Image): number[] =>
  [...new Set(bytesAt(image, ...CONTACT_ORDER))].filter((place) => place < 128).sort((a, b) => a - b)
const listContacts = (image: D878Image, places: readonly number[]): D878Image =>
  patchImage(image, [
    [CONTACT_ORDER[0], range(128).map((i) => places[i] ?? 0xff)],
    [CONTACT_IN_USE, range(128).map((place) => (places.includes(place) ? 0 : 0xff))],
  ])
export const ANALOG_CONTACTS: RowTable = {
  id: 'analogContacts',
  areas: [CONTACT_ORDER, [CONTACT_IN_USE, 0x80], [0x2940000, 128 * 24]],
  count: 128,
  used: analogContacts,
  cells: (image, place) => {
    const at = CONTACT[0] + place * CONTACT[1]
    // The number has room for 14 digits, but only 10 are known to work.
    return [text(image, 'name', at + 8, 15), packed(image, 'digits', at, 5, '0123456789', at + 7)]
  },
  add: (image, place) => listContacts(patchImage(image, [[CONTACT[0] + place * CONTACT[1], [0x10, 0, 0, 0, 0, 0, 0, 1, ...encodeText(`Contact ${place + 1}`, 16)]]]), [...analogContacts(image), place].sort((a, b) => a - b)),
  remove: (image, place) => listContacts(patchImage(image, [[CONTACT[0] + place * CONTACT[1], new Uint8Array(24).fill(0xff)]]), analogContacts(image).filter((p) => p !== place)),
}

const dtmfAt = (place: number): number => 0x2500500 + place * 16
export const DTMF_CODES: RowTable = {
  id: 'dtmfCodes',
  areas: [[0x2500500, 0x100]],
  ...byContent(16, [0x2500500, 16], [1, ...new Array<number>(15).fill(0xff)], 0xff, (record) => byteAt(record, 0) !== 0xff),
  cells: (image, place) => [code(image, 'code', dtmfAt(place), 16, DTMF_DIGITS)],
  kept: (image) => new Set(channelCodes(image, 1, 0x1f)),
}
/** The codes that channels with this signalling use. */
const channelCodes = (image: D878Image, signalling: number, at: number): number[] =>
  usedPlaces(image, CHANNELS).flatMap((place) => {
    const record = bytesAt(image, CHANNELS.record(place), CHANNELS.length)
    return byteAt(record, 0x1a) >> 4 === signalling ? [byteAt(record, at)] : []
  })

/** The first tone 1000 Hz, the second one 1500 Hz. */
const NEW_TONES = [0x10, 0x27, 0x98, 0x3a]
const RESPONSES = named([option('none'), option('tone'), option('toneAndAnswer')])
export const TWO_TONE_CODES: RowTable = {
  id: 'twoToneCodes',
  areas: [[0x24c1100, 0x180], [0x24c1280, 0x10]],
  ...inBits({ count: 24, inUse: 0x24c1280, usedBit: 1 }, [0x24c1100, 16], (place) => [...NEW_TONES, 0, 0, 0, 0, ...encodeText(`Code${place + 1}`, 8)], 0xff),
  cells: (image, place) => {
    const at = 0x24c1100 + place * 16
    return [text(image, 'name', at + 8, 7), hertz(image, 'firstTone', at), hertz(image, 'secondTone', at + 2)]
  },
  kept: (image) => new Set(channelCodes(image, 2, 0x1d)),
}
export const TWO_TONE_FUNCTIONS: RowTable = {
  id: 'twoToneFunctions',
  areas: [[0x24c2400, 0x200], [0x24c2600, 0x10]],
  ...inBits({ count: 16, inUse: 0x24c2600, usedBit: 1 }, [0x24c2400, 32], (place) => [...NEW_TONES, 0, ...encodeText(`Func${place + 1}`, 27)], 0xff),
  cells: (image, place) => {
    const at = 0x24c2400 + place * 32
    return [text(image, 'name', at + 5, 7), hertz(image, 'firstTone', at), hertz(image, 'secondTone', at + 2), choice(image, 'response', at + 4, RESPONSES)]
  },
}

const STANDARDS = named(['ZVEI1', 'ZVEI2', 'ZVEI3', 'PZVEI', 'DZVEI', 'PDZVEI', 'CCIR1', 'CCIR2', 'PCCIR', 'EEA', 'Euro Signal', 'NATEL', 'MODAT', 'CCITT', 'EIA'])
const toneTime = (image: D878Image, address: number): Cell => number(image, 'toneTime', address, 1, { min: 30, max: 100 })
export const FIVE_TONE_CODES: RowTable = {
  id: 'fiveToneCodes',
  areas: [[0x24c0000, 0xc80], [0x24c0c80, 0x10]],
  ...inBits({ count: 100, inUse: 0x24c0c80, usedBit: 1 }, [0x24c0000, 32], (place) => [0, 0, 5, 70, ...hexBytes('12345'.padEnd(40, '0')), ...encodeText(`Code${place + 1}`, 7, 0x20), 0], 0xff),
  cells: (image, place) => {
    const at = 0x24c0000 + place * 32
    return [text(image, 'name', at + 0x18, 7, undefined, 0x20), choice(image, 'standard', at + 1, STANDARDS), packed(image, 'code', at + 4, 20, HEX_DIGITS, at + 2), toneTime(image, at + 3)]
  },
  kept: (image) => new Set(channelCodes(image, 3, 0x1e)),
}
const FUNCTIONS = named(['openSquelch', 'callAll', 'alarm', 'remoteKill', 'remoteStun', 'remoteWake', 'messageGroup'].map(option))
export const FIVE_TONE_FUNCTIONS: RowTable = {
  id: 'fiveToneFunctions',
  areas: [[0x24c0d00, 0x200]],
  ...byContent(16, [0x24c0d00, 32], [0, 0, 5, 1, 2, 3, 4, 5], 0, (record) => record.some((b) => b !== 0 && b !== 0xff)),
  cells: (image, place) => {
    const at = 0x24c0d00 + place * 32
    return [text(image, 'name', at + 0x10, 7), choice(image, 'function', at, FUNCTIONS), choice(image, 'response', at + 1, RESPONSES), code(image, 'code', at + 3, 12, HEX_DIGITS, at + 2)]
  },
}
/** The radio's own code, and the ones sent when transmitting starts and ends: standard, length, time of a tone, digits. */
const OWN: Area[] = [[0x24c1022, 10], [0x24c1041, 15], [0x24c1061, 15]]
export const FIVE_TONE_OWN: RowTable = {
  id: 'fiveToneOwn',
  areas: OWN,
  count: OWN.length,
  used: () => range(OWN.length),
  rowName: (place) => [message('anytone/d878uvii:rows.ownCode'), message('anytone/d878uvii:rows.atStart'), message('anytone/d878uvii:rows.atEnd')][place] ?? '',
  cells: (image, place) => {
    const [at, length] = OWN[place] ?? [0, 0]
    return [choice(image, 'standard', at, STANDARDS), code(image, 'code', at + 3, length - 3, HEX_DIGITS, at + 1), toneTime(image, at + 2)]
  },
}

/** The codes a channel can use with its signalling, by place. */
export const codeOptions = (image: D878Image, signalling: 'dtmf' | 'twoTone' | 'fiveTone'): [number, Label][] => {
  const [table, start, step, at, length] = (
    { dtmf: [DTMF_CODES, 0x2500500, 16, 0, 16], twoTone: [TWO_TONE_CODES, 0x24c1100, 16, 8, 7], fiveTone: [FIVE_TONE_CODES, 0x24c0000, 32, 0x18, 7] } as const
  )[signalling]
  return table.used(image).map((place) => {
    const field = bytesAt(image, start + place * step + at, length)
    return [place, `${place + 1} - ${signalling === 'dtmf' ? decodeDigits(field, DTMF_DIGITS) : String.fromCharCode(...field.filter((b) => b >= 0x20 && b < 0x7f)).trimEnd()}`]
  })
}

/** The tables that share a tab. */
export const ENCRYPTION_TABLES = [BASIC_KEYS, AES_KEYS, ARC4_KEYS]
export const HOT_KEY_TABLES = [HOT_KEYS, STATUS_MESSAGES, QUICK_CALLS]
export const ROAMING_TABLES = [GPS_ROAMING, REPEATER_OFFSETS]
export const SIGNALLING_TABLES = [DTMF_CODES, TWO_TONE_CODES, TWO_TONE_FUNCTIONS, FIVE_TONE_CODES, FIVE_TONE_FUNCTIONS, FIVE_TONE_OWN, ANALOG_CONTACTS]
export const areasOf = (tables: readonly RowTable[]): Area[] => tables.flatMap((table) => [...table.areas])
