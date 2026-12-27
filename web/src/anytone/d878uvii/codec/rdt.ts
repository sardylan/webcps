// The .rdt files of the radio's original program, as its version 4.00 writes them ("V1303").
//
// A file is a list of fields without names or places: numbers, little-endian, and texts ended by a 0 unless they fill
// their field. The same function (fields) goes through them to read and to write, and moves each to or from its
// place in the radio's memory. Bits of the memory that the file does not have are 0 in an image read from one.

import { fail, ok, type Result } from '../../../codec/result'
import { SECOND_PART, TX_COLOR_CODE, VFOS, withTxColorCodes } from './channel'
import { listTalkGroups, TALK_GROUP_KIND } from './entries'
import { AREAS, bcdBytes, byteAt, bytesAt, FILE_LENGTH, HEADER_LENGTH, MAGIC, MODEL, numberBytes, offsetOf, readBcd, readNumber, type D878Image } from './image'
import { HIDDEN_ZONES, readMembers, SELECTED, ZONE_KIND } from './members'
import { listMessages, MESSAGE_COUNT, messageAt, usedMessages } from './messages'
import { ANALOG_CONTACTS, BASIC_KEYS, DTMF_CODES, FIVE_TONE_CODES, FIVE_TONE_FUNCTIONS, FM_STATIONS, REPEATER_OFFSETS, STATUS_MESSAGES, TWO_TONE_CODES, TWO_TONE_FUNCTIONS } from './rowTables'
import { decodeDigits, DTMF_DIGITS, encodeDigits, HEX_DIGITS, hexBytes, keyDigits } from './rows'
import { bitsPatch, CHANNELS, isUsed, RADIO_IDS, ROAMING_CHANNELS, ROAMING_ZONES, RX_GROUPS, SCAN_LISTS, TALK_GROUPS, usedPlaces, ZONES, type Bits } from './tables'
import { CURRENT_CHANNEL } from './settings'
import { FIRST_AREAS } from './used'

const VERSION = 'V1303'
/** After the version and the length: the model, its band and the version of the hardware. */
const RADIO = [...'D878UVII'].map((c) => c.charCodeAt(0)).concat(0, 0, [...'V101'].map((c) => c.charCodeAt(0)))
/** What the radio answers when asked for its identification. */
const IDENTITY = [...[...MODEL].map((c) => c.charCodeAt(0)), 0, ...[...'V101'].map((c) => c.charCodeAt(0)), 0, 0, 6]
/** Of the version at both ends and the length, which counts neither. */
const FRAME = 14

/** One way through a file: each takes the value of the memory, and returns the one of the file. */
interface Fields {
  number: (size: number, value: number) => number
  /** Up to `max` characters, one in each byte. */
  text: (max: number, value: string) => string
  bytes: (length: number, value: ArrayLike<number>) => Uint8Array
}

const codes = (text: string, length = text.length): number[] => Array.from({ length }, (_, i) => (i < text.length ? text.charCodeAt(i) : 0))
const characters = (bytes: Uint8Array): string => Array.from(bytes, (b) => String.fromCharCode(b)).join('')
const untilEnd = (bytes: Uint8Array): string => characters(bytes).split(/[\0\xff]/, 1)[0] ?? ''

const reader = (file: Uint8Array): Fields & { left: () => number } => {
  let at = 0
  const take = (length: number): Uint8Array => {
    if (at + length > file.length) throw new RangeError('the file ends too early')
    at += length
    return file.subarray(at - length, at)
  }
  return {
    number: (size) => readNumber(take(size), 0, size),
    text: (max) => {
      const rest = file.subarray(at, at + max)
      const end = rest.indexOf(0)
      return characters(take(end < 0 ? max : end + 1)).replace('\0', '')
    },
    bytes: take,
    left: () => file.length - at,
  }
}

const writer = (out: number[]): Fields => {
  const add = (bytes: ArrayLike<number>): void => {
    for (let i = 0; i < bytes.length; i++) out.push(bytes[i] ?? 0)
  }
  return {
    number: (size, value) => {
      add(numberBytes(value, size))
      return value
    },
    text: (max, value) => {
      const kept = value.slice(0, max)
      add(codes(kept, Math.min(max, kept.length + 1)))
      return kept
    },
    bytes: (length, value) => {
      const field = Uint8Array.from({ length }, (_, i) => value[i] ?? 0)
      add(field)
      return field
    },
  }
}

/** The six texts of a talk group, by their place in its record, and their most characters. */
const TALK_GROUP_TEXTS = [[1, 16], [0x13, 15], [0x28, 8], [0x31, 16], [0x42, 16], [0x53, 16]] as const

/** The talk groups, packed: ID, place, type and alert in six bytes, then the texts in 7 bits for each character. */
const packTalkGroups = (image: D878Image): number[] => {
  const out: number[] = []
  for (const place of usedPlaces(image, TALK_GROUPS)) {
    const record = bytesAt(image, TALK_GROUPS.record(place), TALK_GROUPS.length)
    const [type, alert] = [byteAt(record, 0), byteAt(record, 0x27)]
    out.push(...numberBytes(readBcd(record, TALK_GROUP_KIND.idOffset) ?? 0, 3), ...numberBytes(place + 1 + ((type & 3) << 20) + ((alert & 3) << 22), 3))
    let [bits, held] = [0, 0]
    for (const [at, max] of TALK_GROUP_TEXTS) {
      for (const code of [...codes(untilEnd(record.subarray(at, at + max))), 0]) {
        bits |= (code & 0x7f) << held
        held += 7
        while (held >= 8) {
          out.push(bits & 0xff)
          bits >>= 8
          held -= 8
        }
      }
    }
    if (held > 0) out.push(bits)
  }
  return [...out, 0]
}

const unpackTalkGroups = (packed: Uint8Array, add: (place: number, record: Uint8Array) => void): void => {
  let at = 0
  // The last byte is of no use.
  while (at < packed.length - 1) {
    const record = new Uint8Array(TALK_GROUPS.length)
    const [id, rest] = [readNumber(packed, at, 3), readNumber(packed, at + 3, 3)]
    record.set([(rest >> 20) & 3])
    record.set(bcdBytes(id), TALK_GROUP_KIND.idOffset)
    record.set([(rest >> 22) & 3], 0x27)
    let bit = (at + 6) * 8
    for (const [field, max] of TALK_GROUP_TEXTS) {
      for (let i = 0; ; i++, bit += 7) {
        if (bit + 7 > packed.length * 8) throw new RangeError('the talk groups end too early')
        const code = (readNumber(packed, bit >> 3, 2) >> (bit & 7)) & 0x7f
        if (code === 0) break
        if (i < max) record[field + i] = code
      }
      bit += 7
    }
    add((rest & 0xfffff) - 1, record)
    at = Math.ceil(bit / 8)
  }
}

const GENERAL = 0x2500000
const MORE = 0x2501400
const APRS = 0x2501000
const FIVE_TONE = 0x24c1000
const DTMF = 0x24c1080
const ALARM = 0x24c1400
/** The zones, offsets and lists that a field may name. */
const MOST = 249
/** The FM station of the VFO, after the 100 ones. */
const FM_VFO = 100
const run = (first: number, last: number): number[] => Array.from({ length: last - first + 1 }, (_, i) => first + i)

/** Goes through every field after the header, changing the memory of `image` to what each field returns. */
const fields = (file: Fields, image: D878Image): void => {
  const get = (address: number, size = 1): number => readNumber(bytesAt(image, address, size), 0, size)
  const put = (address: number, bytes: ArrayLike<number>): void => image.bytes.set(bytes, offsetOf(address, bytes.length))
  /** A number as the radio has it, or one that the file has with other bytes. */
  const plain = (address: number, size = 1, inFile = size): void => put(address, numberBytes(file.number(inFile, get(address, size)), size))
  const each = (base: number, ...places: number[]): void => places.forEach((place) => plain(base + place))
  const bits = (address: number, width = 1, shift = 0): void => {
    const mask = ((1 << width) - 1) << shift
    const value = file.number(1, (get(address) & mask) >> shift)
    put(address, [(get(address) & ~mask) | ((value << shift) & mask)])
  }
  /** A place in a table: one more in the file, where 0 is none. */
  const place = (address: number, size = 1, inFile = size, max = MOST, none = 256 ** size - 1): void => {
    const stored = get(address, size)
    const value = file.number(inFile, stored > max ? 0 : stored + 1)
    put(address, numberBytes(value === 0 ? none : value - 1, size))
  }
  /** Of 8 digits; `unit` is how many of the radio's units one of the file is. */
  const bcd = (address: number, size = 4, unit = 1): void => {
    const value = file.number(size, Math.floor((readBcd(bytesAt(image, address, 4), 0) ?? 0) / unit)) * unit
    if (value > 99_999_999) throw new RangeError('more than 8 digits')
    put(address, bcdBytes(value))
  }
  const text = (address: number, max: number, length = max): void =>
    put(address, codes(file.text(max, untilEnd(bytesAt(image, address, length))).slice(0, length), length))
  /** A digit in each byte, as many as another field says. */
  const digits = (address: number, max: number, count: number, length = max): void => {
    const typed = decodeDigits(bytesAt(image, address, Math.min(count, length)), HEX_DIGITS)
    put(address, encodeDigits(file.text(max, typed).toUpperCase(), HEX_DIGITS, length, 0).map((digit) => Math.max(0, digit)))
  }
  /** Two digits in each byte. */
  const packed = (address: number, count: number): void => {
    const typed = keyDigits(bytesAt(image, address, 20), 40).slice(0, count)
    put(address, hexBytes(file.text(40, typed).replace(/[^\da-f]/gi, '0').padEnd(40, '0')))
  }
  /** DTMF digits after their number, a byte each, up to an 0xFF. */
  const dtmf = (address: number, always: boolean): void => {
    const typed = decodeDigits(bytesAt(image, address, 16), DTMF_DIGITS)
    const count = file.number(1, typed.length)
    put(address, encodeDigits(always || count > 0 ? file.text(16, typed).toUpperCase() : '', DTMF_DIGITS, 16, 0xff).map((digit) => (digit < 0 ? 0xff : digit)))
  }
  const mark = (table: Bits, item: number): void => put(...bitsPatch(image, table, [[item, true]]))
  /** The items of a table: how many, and then each with its place, which counts from `first` in the file. */
  const list = (used: readonly number[], count: number, item: (place: number) => void, { size = 1, first = 0 } = {}): void => {
    const length = file.number(size, used.length)
    for (let i = 0; i < length; i++) {
      const at = file.number(size, (used[i] ?? 0) + first) - first
      if (at < 0 || at >= count) throw new RangeError(`no place ${at} in a table of ${count}`)
      item(at)
    }
  }
  /** The members of a list, after their number. */
  const members = (address: number, max: number, size: number, inFile: number, before = (): void => undefined): void => {
    const none = 256 ** size - 1
    const stored = run(0, max - 1).map((i) => get(address + i * size, size)).filter((member) => member !== none)
    const next = Array.from({ length: file.number(1, stored.length) }, (_, i) => {
      before()
      return file.number(inFile, stored[i] ?? 0)
    })
    if (next.length > max) throw new RangeError(`more than ${max} members`)
    put(address, run(0, max - 1).flatMap((i) => numberBytes(next[i] ?? none, size)))
  }
  /** A field with no place in the memory that is known. */
  const fixed = (size: number, value: number): void => void file.number(size, value)

  fixed(1, 1)
  each(FIVE_TONE, 0x21, 0x22, 0x23, 0x24)
  digits(FIVE_TONE + 0x25, 7, get(FIVE_TONE + 0x23))
  each(FIVE_TONE, 0x36, 0x2c, 0x2d, 0x2e, ...run(0x2f, 0x35))
  list(FIVE_TONE_FUNCTIONS.used(image), 16, (i) => {
    const at = 0x24c0d00 + i * 32
    each(at, 0, 1, 2)
    digits(at + 3, 13, get(at + 2))
    text(at + 0x10, 16, 7)
  }, { first: 1 })
  for (const at of [FIVE_TONE + 0x40, FIVE_TONE + 0x60]) {
    plain(at + 2)
    if (get(at + 2) > 0) {
      packed(at + 4, get(at + 2))
      each(at, 1, 3)
    }
  }
  list(FIVE_TONE_CODES.used(image), 100, (i) => {
    const at = 0x24c0000 + i * 32
    each(at, 0, 1, 2, 3)
    packed(at + 4, get(at + 2))
    text(at + 0x18, 8)
    mark({ count: 100, inUse: 0x24c0c80, usedBit: 1 }, i)
  }, { first: 1 })
  each(FIVE_TONE, 0x37, 0x38)
  list(DTMF_CODES.used(image), 16, (i) => dtmf(0x2500500 + i * 16, true))
  for (const at of [0x10, 0x20, 0x30, 0x40]) dtmf(DTMF + at, false)
  each(DTMF, ...run(0, 5))
  put(DTMF + 6, encodeDigits(characters(file.bytes(3, [...bytesAt(image, DTMF + 6, 3)].map((d) => (DTMF_DIGITS[d] ?? '0').charCodeAt(0)))), DTMF_DIGITS, 3, 0).map((digit) => Math.max(0, digit)))
  each(DTMF, 9, 10, 11)
  plain(GENERAL + 0x23)
  each(DTMF, 12, 13)
  each(0x24c1290, ...run(9, 14))
  list(TWO_TONE_CODES.used(image), 24, (i) => {
    const at = 0x24c1100 + i * 16
    put(at + 4, [0, 0, 0, 0])
    plain(at, 2)
    plain(at + 2, 2)
    text(at + 8, 8)
    mark({ count: 24, inUse: 0x24c1280, usedBit: 1 }, i)
  }, { first: 1 })

  each(GENERAL, ...run(0, 0x14), ...run(0x41, 0x45), ...run(0x15, 0x22), ...run(0x24, 0x28))
  bits(GENERAL + 0x29)
  each(GENERAL, ...run(0x2a, 0x2e))
  bits(GENERAL + 0x2f)
  each(GENERAL, ...run(0x30, 0x33))
  text(0x2500600, 14)
  text(0x2500620, 8)
  each(GENERAL, ...run(0x35, 0x38))
  for (const [at, width] of [[0x39, 1], [0x3a, 1], [0x3b, 4], [0x3c, 1], [0x3e, 1], [0x3f, 1], [0x40, 1]] as const) bits(GENERAL + at, width)
  text(0x2500610, 14)
  each(GENERAL, ...run(0x46, 0x49), 0x4f, 0x50, 0x51)
  for (const at of [0x58, 0x5c, 0x60, 0x64]) plain(GENERAL + at, 4)
  place(GENERAL + 0x68)
  place(GENERAL + 0x69)
  bits(GENERAL + 0x6e)
  place(GENERAL + 0x6f)
  place(GENERAL + 0x70)
  for (const [at, width] of [[0x57, 1], [0x71, 1], [0x4a, 1], [0x4b, 1], [0x4c, 1], [0x4d, 2], [0x52, 4], [0x53, 1]] as const) bits(GENERAL + at, width)
  each(GENERAL, 0xae, 0xaf, ...run(0xb1, 0xba))
  const [units, locks] = [get(GENERAL + 0xbd) & 1, get(GENERAL + 0xbe)]
  const lock = file.number(1, ((locks >> 4) & 1) | (units << 2) | ((locks & 3) << 3) | (((locks >> 3) & 1) << 5))
  put(GENERAL + 0xbd, [(lock >> 2) & 1, ((lock >> 3) & 3) | (((lock >> 5) & 1) << 3) | ((lock & 1) << 4)])
  plain(GENERAL + 0xbf)
  const sound = file.number(1, ((get(GENERAL + 0xbb) & 15) << 4) | (get(GENERAL + 0xc2) & 1))
  put(GENERAL + 0xbb, [sound >> 4])
  put(GENERAL + 0xc2, [sound & 1])

  each(ALARM, ...run(0, 5))
  plain(ALARM + 6, 2)
  each(ALARM, 8, 9, 10)
  plain(ALARM + 0x0e, 2)
  each(ALARM, 0x0b, 0x0c, 0x0d, ...run(0x10, 0x15), 0x40)
  bcd(ALARM + 0x63)
  for (const at of [0, 2, 4, 6]) {
    plain(0x25c0000 + at)
    if (get(0x25c0000 + at) > 0) place(0x25c0001 + at, 1, 2)
  }
  list(STATUS_MESSAGES.used(image), 32, (i) => {
    text(0x25c0100 + i * 32, 32)
    mark({ count: 32, inUse: 0x25c0b00, usedBit: 1 }, i)
  })
  list(run(0, 17), 18, (i) => {
    const at = 0x25c0500 + i * 0x30
    each(at, 0, 1)
    place(at + 2)
    place(at + 4, 4, 2, TALK_GROUPS.count - 1)
    place(at + 3)
    place(at + 8)
  })

  const channels = [...usedPlaces(image, CHANNELS), ...VFOS.filter((vfo) => get(CHANNELS.record(vfo), 4) !== 0xffffffff)]
  list(channels, CHANNELS.count + VFOS.length, (i) => {
    const at = CHANNELS.record(i)
    // What the file does not have starts from 0; the part known is written over it below.
    for (const part of [at, at + SECOND_PART]) if (get(part, 4) === 0xffffffff) put(part, new Uint8Array(CHANNELS.length))
    bcd(at)
    bits(at + 8, 2, 6)
    bcd(at + 4)
    bits(at + 8, 2)
    bits(at + 8, 2, 2)
    bits(at + 8, 2, 4)
    for (const shift of [4, 5, 6, 7]) bits(at + 9, 1, shift)
    bits(at + 9, 2)
    plain(at + 0x0b)
    plain(at + 0x0e, 2)
    bits(at + 9, 2, 2)
    plain(at + 0x0a)
    plain(at + 0x0c, 2)
    plain(at + 0x10, 2)
    plain(at + 0x14, 4, 2)
    plain(at + 0x18)
    bits(at + 0x19, 4)
    bits(at + 0x1a, 4)
    bits(at + 0x19, 4, 4)
    plain(at + 0x1b)
    place(at + 0x1c)
    bits(at + 0x1a, 4, 4)
    each(at, 0x1d, 0x1e, 0x1f, 0x20)
    bits(at + 0x21)
    bits(at + 0x21, 2, 2)
    bits(at + 0x21, 1, 4)
    bits(at + 0x21, 1, 5)
    plain(at + 0x22)
    bits(at + 0x21, 1, 7)
    bits(at + 0x21, 1, 6)
    text(at + 0x23, 16)
    const twoTone = file.number(1, get(at + 0x12) > 15 ? 0 : get(at + 0x12) + 1)
    put(at + 0x12, [Math.max(0, twoTone - 1)])
    bits(at + 0x34)
    bits(at + 0x34, 1, 1)
    for (const [part, width] of [[0x36, 2], [0x37, 2], [0x35, 2], [0x38, 3]] as const) bits(at + part, width)
    // Signed.
    const shift = get(at + 0x39)
    put(at + 0x39, numberBytes(file.number(2, shift > 127 ? shift + 0xff00 : shift), 1))
    fixed(1, 0)
    bits(at + 0x21, 1, 1)
    bits(at + 0x34, 1, 2)
    // Two settings above told as one.
    const slots = (get(at + 0x21) >> 2) & 3
    fixed(1, slots > 0 ? slots + 1 : (get(at + 0x34) >> 1) & 1 ? 0 : 1)
    plain(at + 0x3a)
    for (const bit of [0, 1, 2]) bits(at + 0x3b, 1, bit)
    bits(at + 0x34, 1, 3)
    each(at + SECOND_PART, 0, 1)
    bits(at + 0x34, 1, 4)
    bits(at + 0x3b, 1, 3)
    bits(at + 0x3b, 1, 4)
    bits(at + 0x34, 1, 5)
    each(at, 0x3c, 0x3d)
    bits(at + 0x3b, 1, 5)
    plain(at + TX_COLOR_CODE)
    if (i < CHANNELS.count) mark(CHANNELS, i)
  }, { size: 2 })

  list(usedPlaces(image, RADIO_IDS), RADIO_IDS.count, (i) => {
    const at = RADIO_IDS.record(i)
    bcd(at, 3)
    put(at + 4, [0])
    text(at + 5, 26, 27)
    mark(RADIO_IDS, i)
  })
  const zones: number[] = []
  list(usedPlaces(image, ZONES), ZONES.count, (i) => {
    zones.push(i)
    members(ZONES.record(i), 250, 2, 2)
    // The channel selected on each side: its number in the file, its position among the members in the radio. The program
    // drops a zone when that number is of a channel not in use.
    const inZone = readMembers(image, ZONE_KIND, i)
    for (const selected of SELECTED) {
      const channel = file.number(2, inZone[get(selected + i * 2, 2)] ?? inZone[0] ?? 0)
      put(selected + i * 2, numberBytes(Math.max(0, inZone.indexOf(channel)), 2))
    }
    text(ZONES.name(i), 16, 32)
    mark(ZONES, i)
  })
  for (const zone of zones) {
    if (file.number(1, isUsed(image, HIDDEN_ZONES, zone) ? 1 : 0) > 0) mark(HIDDEN_ZONES, zone)
  }
  list(usedPlaces(image, SCAN_LISTS), SCAN_LISTS.count, (i) => {
    const at = SCAN_LISTS.record(i)
    text(at + 0x0f, 16, 17)
    each(at, 0, 1)
    place(at + 2, 2, 2, CHANNELS.count)
    place(at + 4, 2, 2, CHANNELS.count)
    plain(at + 0x0e)
    for (const time of [6, 8, 10, 12]) plain(at + time, 2, 1)
    members(at + 0x20, 50, 2, 2, () => fixed(1, 0))
    put(at + 0x84, new Uint8Array(12))
    mark(SCAN_LISTS, i)
  })
  const contacts: number[] = []
  list(ANALOG_CONTACTS.used(image), ANALOG_CONTACTS.count, (i) => {
    const at = 0x2940000 + i * 24
    contacts.push(i)
    const count = file.number(1, get(at + 7))
    if (count > 14) throw new RangeError('more than 14 digits')
    const typed = characters(file.bytes(count, codes(keyDigits(bytesAt(image, at, 7), 14).slice(0, count))))
    put(at, [...hexBytes(typed.replace(/\D/g, '0').padEnd(14, '0')), count])
    text(at + 8, 15, 16)
  })
  contacts.forEach((contact, i) => {
    put(0x2900000 + i, [contact])
    put(0x2900100 + contact, [0])
  })

  const groups = packTalkGroups(image)
  unpackTalkGroups(file.bytes(file.number(3, groups.length), groups), (i, record) => {
    if (i < 0 || i >= TALK_GROUPS.count) throw new RangeError(`no talk group ${i}`)
    put(TALK_GROUPS.record(i), record)
    mark(TALK_GROUPS, i)
  })
  // The digital contacts, packed the same way, and the friends among them. This page keeps neither.
  file.bytes(file.number(4, 1), [0])
  file.bytes(file.number(2, 0) * 3, [])

  list(usedMessages(image), MESSAGE_COUNT, (i) => {
    text(messageAt(i), 200, 256)
    put(0x1640800 + i, [0])
  })
  list([...FM_STATIONS.used(image), FM_VFO], FM_VFO + 1, (i) => {
    const vfo = i === FM_VFO
    const scanned = { count: FM_VFO, inUse: 0x2480220, usedBit: 1 } as const
    if (file.number(1, !vfo && isUsed(image, scanned, i) ? 1 : 0) > 0 && !vfo) mark(scanned, i)
    bcd(vfo ? 0x2480200 : 0x2480000 + i * 4, 2, 100)
    if (!vfo) mark({ count: FM_VFO, inUse: 0x2480210, usedBit: 1 }, i)
  })
  list(usedPlaces(image, RX_GROUPS), RX_GROUPS.count, (i) => {
    text(RX_GROUPS.name(i), 35, 32)
    members(RX_GROUPS.record(i), 64, 4, 2)
    mark(RX_GROUPS, i)
  })
  // Basic keys: each place of the memory with its ID and its key, the high byte first.
  const word = (address: number): void => {
    const value = file.number(2, get(address) * 256 + get(address + 1))
    put(address, [value >> 8, value & 0xff])
  }
  list(BASIC_KEYS.used(image), 32, (i) => {
    word(0x24c1700 + i * 2)
    word(0x24c1810 + i * 0x28)
  })
  list(REPEATER_OFFSETS.used(image), 250, (i) => plain(0x24c2000 + i * 4, 4, 3))
  list(TWO_TONE_FUNCTIONS.used(image), 16, (i) => {
    const at = 0x24c2400 + i * 32
    plain(at, 2)
    plain(at + 2, 2)
    plain(at + 4)
    text(at + 5, 16, 27)
    mark({ count: 16, inUse: 0x24c2600, usedBit: 1 }, i)
  })
  for (const melody of [GENERAL + 0x72, GENERAL + 0x86, GENERAL + 0x9a, MORE + 0x46, MORE + 0x5a]) {
    for (const note of [0, 2, 4, 6, 8]) {
      plain(melody + note, 2)
      // In milliseconds, and in tens of them in the radio.
      put(melody + 10 + note, numberBytes(Math.floor(file.number(2, get(melody + 10 + note, 2) * 10) / 10), 2))
    }
  }
  text(APRS + 0x280, 32)

  plain(APRS)
  bcd(APRS + 1)
  each(APRS, 5, 6, 7)
  plain(APRS + 8, 2)
  each(APRS, ...run(0x0a, 0x15))
  text(APRS + 0x16, 6)
  plain(APRS + 0x1c)
  text(APRS + 0x1d, 6)
  plain(APRS + 0x23)
  text(APRS + 0x24, 20)
  put(APRS + 0x39, file.bytes(2, bytesAt(image, APRS + 0x39, 2)))
  text(APRS + 0x200, 60)
  bits(APRS + 0x3b, 2)
  plain(APRS + 0x3c)
  list(usedPlaces(image, ROAMING_CHANNELS), ROAMING_CHANNELS.count, (i) => {
    const at = ROAMING_CHANNELS.record(i)
    bcd(at)
    bcd(at + 4)
    each(at, 8, 9)
    text(at + 10, 16, 22)
    mark(ROAMING_CHANNELS, i)
  }, { size: 2 })
  list(usedPlaces(image, ROAMING_ZONES), ROAMING_ZONES.count, (i) => {
    text(ROAMING_ZONES.name(i), 16, 64)
    members(ROAMING_ZONES.record(i), 64, 1, 1)
    mark(ROAMING_ZONES, i)
  }, { size: 2 })
  bits(APRS + 0x3d)
  bits(APRS + 0x3e, 2)
  place(APRS + 0x3f, 1, 1, 7)
  fixed(1, 0)
  fixed(3, 1)
  for (const i of run(0, 7)) place(APRS + 0x40 + i * 2, 2, 2, CURRENT_CHANNEL - 1, CURRENT_CHANNEL)
  bits(APRS + 0x78)
  for (const i of run(0, 7)) bits(APRS + 0x79 + i, 2)
  bits(APRS + 0x81, 4)
  fixed(1, 0)
  fixed(4, 0)
  fixed(1, 0)
  for (const i of run(0, 7)) bcd(APRS + 0x50 + i * 4)
  each(APRS, ...run(0x70, 0x77))
  fixed(1, 0)
  for (const i of run(0, 31)) {
    const at = APRS + 0x800 + i * 8
    plain(at)
    put(at + 1, file.bytes(6, bytesAt(image, at + 1, 6)))
  }
  for (const i of run(0, 31)) plain(APRS + 0x807 + i * 8)
  put(APRS + 0x83, file.bytes(36, bytesAt(image, APRS + 0x83, 35)).subarray(0, 35))
  plain(APRS + 0x82)
  plain(APRS + 0xa6, 2, 4)
  for (const bit of run(0, 7)) bits(APRS + 0xa8, 1, bit)
  bits(APRS + 0xa9)
  plain(APRS + 0xaa)
  fixed(1, 0)
  for (const i of run(0, 7)) bcd(APRS + 0xac + i * 4)
  each(APRS, 0xab, 0xcc)
  // Seven fixed positions of eight numbers.
  for (const position of run(0, 6)) each(APRS + 0xcd + position, ...run(0, 7).map((i) => i * 7))

  plain(GENERAL + 0xd4)
  for (const i of run(0, 3)) plain(GENERAL + 0xc4 + i * 4, 4)
  for (const at of [0xd5, 0xd6, 0xd7]) bits(GENERAL + at)
  each(GENERAL, 0xd8, 0xd9)
  place(GENERAL + 0xda)
  place(GENERAL + 0xdb)
  fixed(1, 0)
  each(GENERAL, ...run(0xdd, 0xe7), 0xdc, 0xe8, 0xe9, 0x34, ...run(0xea, 0xee))
  each(MORE, 0x20, 0x21)
  place(MORE + 0x22)
  place(MORE + 0x23)
  fixed(2, 0)
  each(MORE, 0x34, 0x35, 0x36)
  plain(GENERAL + 0xbc)
  for (const i of run(0, 3)) plain(MORE + 0x24 + i * 4, 4)
  each(MORE, ...run(0x37, 0x3a))
  each(GENERAL, 0xc0, 0xc1)
  each(MORE, ...run(0x3b, 0x3f))
  plain(GENERAL + 0xc3)
  each(MORE, ...run(0x40, 0x44))
  // The program knows no value over 2, and the radio may have one.
  put(MORE + 0x6e, [file.number(1, Math.min(2, get(MORE + 0x6e)))])
  each(MORE, ...run(0x6f, 0x72), 0, 1, 0x1e, 0x1f)
  text(MORE + 2, 27)
  for (const i of run(0, 254)) {
    const [at, table] = [0x24c4000 + i * 64, { count: 255, inUse: 0x24c8000, usedBit: 1 } as const]
    const used = isUsed(image, table, i)
    const typed = untilEnd(file.bytes(64, codes(used ? keyDigits(bytesAt(image, at + 1, 32), get(at + 0x22)) : '')))
    fixed(1, used ? i + 1 : 0)
    const count = file.number(1, used ? get(at + 0x22) : 0)
    // The program shows some keys as "x", and has none for them.
    if (count > 0 && /^[\da-f]+$/i.test(typed)) {
      put(at, [i + 1, ...hexBytes(evenDigits(typed).padEnd(64, '0')), 0, Math.min(64, typed.length)])
      mark(table, i)
    }
  }
  for (const i of run(0, 31)) {
    each(0x2504000 + i * 32, ...run(0, 9))
    plain(0x250400c + i * 32, 2)
  }
  for (const i of run(0, 254)) {
    const [at, table] = [0x25c0c00 + i * 16, { count: 255, inUse: 0x25c1c00, usedBit: 1 } as const]
    const used = isUsed(image, table, i)
    const kept = file.number(1, used ? i + 1 : 0) > 0
    const typed = characters(file.bytes(10, codes(keyDigits(used ? bytesAt(image, at + 1, 5) : new Uint8Array(5), 10))))
    if (kept && /^[\da-f]{10}$/i.test(typed)) {
      put(at, [i + 1, ...hexBytes(typed)])
      mark(table, i)
    }
  }
  bcd(0x2582000, 3)
  text(0x2582005, 26, 27)
  plain(0x2582004)
}

/** A last digit without a pair is alone in its byte. */
const evenDigits = (digits: string): string => (digits.length % 2 === 0 ? digits : `${digits.slice(0, -1)}0${digits.slice(-1)}`)

/** A memory with nothing in use, and every setting 0. */
const emptyMemory = (): Uint8Array => {
  const bytes = new Uint8Array(FILE_LENGTH).fill(0xff, HEADER_LENGTH)
  bytes.set([...codes(MAGIC), ...IDENTITY])
  for (const [address, length] of FIRST_AREAS) {
    if (AREAS.some(([start, size]) => address >= start && address + length <= start + size)) bytes.fill(0, offsetOf(address, length), offsetOf(address, length) + length)
  }
  // Hot keys and quick calls that open and call nothing.
  for (let at = 0x25c0502; at < 0x25c0500 + 18 * 0x30; at += 0x30) bytes.fill(0xff, offsetOf(at), offsetOf(at) + 7)
  for (const at of [1, 3, 5, 7]) bytes[offsetOf(0x25c0000 + at)] = 0xff
  // The time of a tone of the 5-tone codes at the start and the end, which the file has only with a code.
  for (const at of [0x43, 0x63]) bytes[offsetOf(FIVE_TONE + at)] = 70
  // The bits of the two VFOs, after the ones of the channels.
  bytes[offsetOf(CHANNELS.inUse + CHANNELS.count / 8)] = 3
  // Tables whose empty places are 0xFF.
  const vfos = CHANNELS.record(CHANNELS.count)
  for (const [address, length] of [
    [TALK_GROUPS.inUse, 0x4e3], [0x1640000, 0x640], [0x1640800, 0x64], [0x2900000, 0x180], [0x2940000, 0xc00], [0x24c1700, 0x40], [0x24c1800, 0x500],
    [0x2480000, 0x190], [0x2500500, 0x100], [vfos, 0x80], [vfos + SECOND_PART, 0x80], [0x24c0000, 0xc80], [0x24c1100, 0x180], [0x24c2400, 0x200],
  ] as const) bytes.fill(0xff, offsetOf(address, length), offsetOf(address, length) + length)
  return bytes
}

export const isRdt = (bytes: Uint8Array): boolean => /^V\d{4}$/.test(characters(bytes.subarray(0, VERSION.length)))

export const loadRdt = (fileName: string, bytes: Uint8Array): Result<D878Image> => {
  if (characters(bytes.subarray(0, VERSION.length)) !== VERSION) return fail('anytone/d878uvii:error.rdtVersion')
  const damaged: Result<D878Image> = fail('anytone/d878uvii:error.damaged')
  const start = VERSION.length + 4
  if (readNumber(bytes, VERSION.length, 4) !== bytes.length - FRAME || characters(bytes.subarray(-VERSION.length)) !== VERSION) return damaged
  if (characters(bytes.subarray(start, start + 8)) !== characters(Uint8Array.from(RADIO.slice(0, 8)))) return fail('anytone/d878uvii:error.notImage')
  const file = reader(bytes.subarray(start + RADIO.length, -VERSION.length))
  const image = { fileName, bytes: emptyMemory() }
  try {
    fields(file, image)
  } catch (error) {
    if (error instanceof RangeError) return damaged
    throw error
  }
  return file.left() === 0 ? ok(listMessages(listTalkGroups(image))) : damaged
}

export const saveRdt = (image: D878Image): Uint8Array => {
  const body: number[] = []
  fields(writer(body), { ...image, bytes: withTxColorCodes(image).bytes.slice() })
  return Uint8Array.from([...codes(VERSION), ...numberBytes(RADIO.length + body.length, 4), ...RADIO, ...body, ...codes(VERSION)])
}
