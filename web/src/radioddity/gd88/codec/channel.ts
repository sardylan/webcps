// The channels of the GD-88: 32-byte records, in the order of their zones. Only the bits whose meaning
// is known are written; every other bit keeps the value read (alarm, prompt, call confirmation, relay,
// encryption, APRS channel).

import { fail, message, ok, type Message, type Result } from '../../../codec/result'
import { byteAt, contactCount, numberBytes, patchImage, readNumber, RECORD_LENGTH, zoneChannels, zoneCount, type Gd88Image } from './image'
import { checkName, decodeName, encodeName, NAME_LENGTH } from './name'
import { DCS, TONES_HZ } from './tables'

export const MIN_HZ = 136_000_000
export const MAX_HZ = 480_000_000
/** RX groups and scan lists have this many places each; 0 is none. */
export const LIST_COUNT = 250
const RX_GROUPS = { offset: 0xe6bf, length: 210 }
const SCAN_LISTS = { offset: 0x13cf, length: 216 }

/** The lists that have a name, by the number channels use, from 1. */
const readListNames = (image: Gd88Image, { offset, length }: typeof RX_GROUPS): Map<number, string> =>
  new Map(
    Array.from({ length: LIST_COUNT }, (_, i): [number, string] => {
      const start = offset + i * length
      return [i + 1, decodeName(image.bytes.subarray(start, start + NAME_LENGTH))]
    }).filter(([, name]) => name !== ''),
  )
export const readRxGroups = (image: Gd88Image): Map<number, string> => readListNames(image, RX_GROUPS)
export const readScanLists = (image: Gd88Image): Map<number, string> => readListNames(image, SCAN_LISTS)

/** In the order of their codes: the last two receive both, and transmit as their name says. */
export const CHANNEL_TYPES = ['analog', 'digital', 'bothTxAnalog', 'bothTxDigital'] as const
export type ChannelType = (typeof CHANNEL_TYPES)[number]
export const TONE_KINDS = ['off', 'ctcss', 'dcs', 'dcsInverted'] as const
/** `index` is a place in TONES_HZ or DCS. */
export interface Tone {
  kind: (typeof TONE_KINDS)[number]
  index: number
}
/** When a digital channel may transmit: always, or when the frequency is free (byte 0x15, bits 6-5). */
export const TX_POLICIES: ReadonlyMap<number, 'always' | 'colorCode' | 'free'> = new Map([
  [0, 'always'],
  [2, 'colorCode'],
  [3, 'free'],
])

export interface Channel {
  name: string
  rxHz: number
  txHz: number
  type: ChannelType
  highPower: boolean
  /** 25 kHz instead of 12.5 kHz. */
  wide: boolean
  rxOnly: boolean
  rxTone: Tone
  txTone: Tone
  rxSlot: number
  txSlot: number
  /** False for "simplex": the time slots are not used. */
  doubleSlot: boolean
  rxColorCode: number
  txColorCode: number
  txPolicyCode: number
  /** Number of the contact called, 0 for none. */
  contactId: number
  /** Place of the RX group and of the scan list, 0 for none. */
  rxGroup: number
  scanList: number
}

const offsetOf = (image: Gd88Image, zone: number, index: number): number => {
  const channels = zone >= 0 && zone < zoneCount(image) ? zoneChannels(image, zone) : null
  if (!channels || index < 0 || index >= channels.count) {
    throw new RangeError(`no channel ${index} in zone ${zone}`)
  }
  return channels.offset + index * RECORD_LENGTH
}

/** Decodes a channel by the place of its zone and its place in it, both from 0. */
export const readChannel = (image: Gd88Image, zone: number, index: number): Channel => {
  const offset = offsetOf(image, zone, index)
  const record = image.bytes.subarray(offset, offset + RECORD_LENGTH)
  const at = (i: number): number => byteAt(record, i)
  const flag = (i: number, bit: number): boolean => (at(i) & bit) !== 0
  const tone = (kind: number, index: number): Tone => ({ kind: TONE_KINDS[kind & 3] ?? 'off', index })
  return {
    name: decodeName(record.subarray(2, 2 + NAME_LENGTH)),
    rxHz: readNumber(record, 0x0c, 4),
    txHz: readNumber(record, 0x10, 4),
    type: CHANNEL_TYPES[at(0x14) >> 6] ?? 'analog',
    highPower: flag(0x14, 0x20),
    wide: flag(0x14, 0x10),
    rxOnly: flag(0x19, 0x10),
    rxTone: tone(at(0x1a), at(0x1b)),
    txTone: tone(at(0x1a) >> 2, at(0x1c)),
    rxSlot: flag(0x14, 0x01) ? 2 : 1,
    txSlot: flag(0x1d, 0x02) ? 2 : 1,
    doubleSlot: flag(0x1d, 0x04),
    rxColorCode: at(0x15) & 0x0f,
    txColorCode: at(0x1d) >> 4,
    txPolicyCode: (at(0x15) >> 5) & 3,
    contactId: at(0x1e) | ((at(0x1f) & 0x0f) << 8),
    rxGroup: at(0x17),
    scanList: at(0x18),
  }
}

export const readChannels = (image: Gd88Image, zone: number): Channel[] =>
  Array.from({ length: zoneChannels(image, zone).count }, (_, index) => readChannel(image, zone, index))

const recordOf = (image: Gd88Image, zone: number, index: number): Uint8Array =>
  image.bytes.subarray(offsetOf(image, zone, index), offsetOf(image, zone, index) + RECORD_LENGTH)

/** Compares a channel of two images with the same zones. */
export const isChanged = (a: Gd88Image, b: Gd88Image, zone: number, index: number): boolean => {
  const record = recordOf(b, zone, index)
  return recordOf(a, zone, index).some((byte, i) => byte !== record[i])
}

/** Puts back a channel as it is in `source`, an image with the same zones. */
export const restoreChannel = (image: Gd88Image, source: Gd88Image, zone: number, index: number): Gd88Image =>
  patchImage(image, offsetOf(image, zone, index), recordOf(source, zone, index))

export type ChannelErrors = Partial<Record<keyof Channel, Message>>

const inRange = (value: number, min: number, max: number): boolean => Number.isInteger(value) && value >= min && value <= max

/** Checks a channel. A value as stored is accepted even when it is out of what the page knows. */
export const validateChannel = (image: Gd88Image, channel: Channel, stored: Channel): ChannelErrors => {
  const errors: ChannelErrors = {}
  const name = checkName(channel.name, stored.name)
  if (name) errors.name = name
  for (const key of ['rxHz', 'txHz'] as const) {
    if (channel[key] !== stored[key] && !inRange(channel[key], MIN_HZ, MAX_HZ)) {
      errors[key] = Number.isInteger(channel[key])
        ? message('error.frequencyRange', { min: MIN_HZ / 1_000_000, max: MAX_HZ / 1_000_000 })
        : message('error.frequency')
    }
  }
  for (const key of ['rxTone', 'txTone'] as const) {
    const { kind, index } = channel[key]
    const known = kind === 'off' ? inRange(index, 0, 255) : inRange(index, 0, (kind === 'ctcss' ? TONES_HZ : DCS).length - 1)
    if (!known && !(kind === stored[key].kind && index === stored[key].index)) {
      errors[key] = message(kind === 'ctcss' ? 'error.tone' : 'error.dcs')
    }
  }
  const ranges = [
    ['rxSlot', 1, 2],
    ['txSlot', 1, 2],
    ['rxColorCode', 0, 15],
    ['txColorCode', 0, 15],
    ['contactId', 0, contactCount(image)],
    ['rxGroup', 0, LIST_COUNT],
    ['scanList', 0, LIST_COUNT],
  ] as const
  for (const [key, min, max] of ranges) {
    if (channel[key] !== stored[key] && !inRange(channel[key], min, max)) errors[key] = message('error.range', { min, max })
  }
  if (channel.txPolicyCode !== stored.txPolicyCode && !TX_POLICIES.has(channel.txPolicyCode)) errors.txPolicyCode = message('error.option')
  return errors
}

/** Changes an existing channel. Fails, changing nothing, when it is not valid. */
export const writeChannel = (image: Gd88Image, zone: number, index: number, channel: Channel): Result<Gd88Image> => {
  const stored = readChannel(image, zone, index)
  const wrong = Object.values(validateChannel(image, channel, stored))[0]
  if (wrong) {
    return fail(wrong)
  }
  const offset = offsetOf(image, zone, index)
  const record = image.bytes.slice(offset, offset + RECORD_LENGTH)
  const setBits = (i: number, mask: number, value: number): void => {
    record[i] = (byteAt(record, i) & ~mask) | (value & mask)
  }
  if (channel.name !== stored.name) {
    record.set(encodeName(channel.name), 2)
  }
  record.set(numberBytes(channel.rxHz, 4), 0x0c)
  record.set(numberBytes(channel.txHz, 4), 0x10)
  setBits(
    0x14,
    0xf1,
    (CHANNEL_TYPES.indexOf(channel.type) << 6) | (channel.highPower ? 0x20 : 0) | (channel.wide ? 0x10 : 0) | (channel.rxSlot === 2 ? 1 : 0),
  )
  setBits(0x15, 0x6f, (channel.txPolicyCode << 5) | channel.rxColorCode)
  record[0x17] = channel.rxGroup
  record[0x18] = channel.scanList
  setBits(0x19, 0x10, channel.rxOnly ? 0x10 : 0)
  setBits(0x1a, 0x0f, (TONE_KINDS.indexOf(channel.txTone.kind) << 2) | TONE_KINDS.indexOf(channel.rxTone.kind))
  record[0x1b] = channel.rxTone.index
  record[0x1c] = channel.txTone.index
  setBits(0x1d, 0xf2, (channel.txColorCode << 4) | (channel.txSlot === 2 ? 2 : 0))
  if (channel.doubleSlot !== stored.doubleSlot) {
    // These two bits always go together.
    setBits(0x1d, 0x05, channel.doubleSlot ? 0x05 : 0)
  }
  record[0x1e] = channel.contactId & 0xff
  setBits(0x1f, 0x0f, channel.contactId >> 8)
  return ok(patchImage(image, offset, record))
}
