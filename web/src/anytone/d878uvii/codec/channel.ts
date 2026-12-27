// The channels: 4,000 records of 64 bytes, each with a second part of 64 bytes 0x2000 further on. Only the bits
// whose meaning is known are written; every other bit keeps the value read. The less used settings are in
// channelSettings.ts.

import { fail, message, ok, type Message, type Result } from '../../../codec/result'
import { CTCSS_TONES_HZ, DCS_CODES } from '../../../codec/tones'
import { bcdBytes, byteAt, bytesAt, numberBytes, patchImage, readBcd, readNumber, type D878Image } from './image'
import { checkName, encodeName } from './name'
import { CHANNELS, isUsed, RADIO_IDS, readName, recordOf, RX_GROUPS, SCAN_LISTS, setUsed, TALK_GROUPS, usedPlaces, type Table } from './tables'

export const SECOND_PART = 0x2000
/** From the start of a channel. The radio has it since firmware 3.06; older ones leave 0 in every channel. */
export const TX_COLOR_CODE = SECOND_PART + 3
/** The two VFOs, stored as channels after the 4,000 ones. */
export const VFOS = [CHANNELS.count, CHANNELS.count + 1]

/** What the radio transmits and receives on, in MHz. */
export const BANDS = [[136, 174], [400, 480]] as const
/** The channel stores its frequencies in units of 10 Hz. */
const UNIT_HZ = 10

/** In the order of their codes: the last two receive both, and transmit as their name says. */
export const CHANNEL_TYPES = ['analog', 'digital', 'bothTxAnalog', 'bothTxDigital'] as const
export type ChannelType = (typeof CHANNEL_TYPES)[number]
export const POWERS = ['low', 'mid', 'high', 'turbo'] as const
export const SQUELCH_MODES = ['carrier', 'tone', 'signaling', 'toneAndSignaling', 'toneOrSignaling'] as const
/** When the channel may transmit. */
export const TX_POLICIES = ['always', 'colorCode', 'free'] as const

/** Channels store the index in this table; the next index is a tone of the channel's own. */
export const TONES_HZ: readonly number[] = [62.5, ...CTCSS_TONES_HZ]
export const CUSTOM_TONE = TONES_HZ.length
/** Channels store the number that the octal code stands for. */
export const DCS: readonly number[] = DCS_CODES.map((code) => Number.parseInt(code, 8))
const DCS_INVERTED = 512

export const TONE_KINDS = ['off', 'ctcss', 'dcs', 'dcsInverted'] as const
export interface Tone {
  kind: (typeof TONE_KINDS)[number]
  /** Place in TONES_HZ (or CUSTOM_TONE), or the number of the DCS code. */
  code: number
}

export interface Channel {
  name: string
  rxHz: number
  txHz: number
  type: ChannelType
  /** Place in POWERS. */
  powerCode: number
  /** 25 kHz instead of 12.5 kHz. */
  wide: boolean
  rxOnly: boolean
  rxTone: Tone
  txTone: Tone
  /** The channel's own CTCSS tone, in hertz. */
  customToneHz: number
  squelchCode: number
  txPolicyCode: number
  /** The one received; also the one sent, by a radio without txColorCode. */
  colorCode: number
  txColorCode: number
  timeSlot: number
  /** Places in their tables. */
  talkGroup: number
  radioId: number
  scanList: number | null
  rxGroup: number | null
}

const NONE = 0xff

export const readChannel = (image: D878Image, place: number): Channel => {
  const record = recordOf(image, CHANNELS, place)
  const at = (i: number): number => byteAt(record, i)
  const tone = (bits: number, ctcss: number, dcs: number): Tone => {
    const code = readNumber(record, dcs, 2)
    return bits & 1
      ? { kind: 'ctcss', code: at(ctcss) }
      : bits & 2
        ? { kind: code >= DCS_INVERTED ? 'dcsInverted' : 'dcs', code: code % DCS_INVERTED }
        : { kind: 'off', code: 0 }
  }
  const rxHz = (readBcd(record, 0) ?? 0) * UNIT_HZ
  const offset = (readBcd(record, 4) ?? 0) * UNIT_HZ
  const direction = at(8) >> 6
  return {
    name: readName(image, CHANNELS, place),
    rxHz,
    txHz: rxHz + (direction === 1 ? offset : direction === 2 ? -offset : 0),
    type: CHANNEL_TYPES[at(8) & 3] ?? 'analog',
    powerCode: (at(8) >> 2) & 3,
    wide: (at(8) & 0x10) !== 0,
    rxOnly: (at(9) & 0x20) !== 0,
    rxTone: tone(at(9), 0x0b, 0x0e),
    txTone: tone(at(9) >> 2, 0x0a, 0x0c),
    customToneHz: readNumber(record, 0x10, 2) / 10,
    squelchCode: (at(0x19) >> 4) & 7,
    txPolicyCode: at(0x1a) & 3,
    colorCode: at(0x20),
    txColorCode: byteAt(bytesAt(image, CHANNELS.record(place) + TX_COLOR_CODE, 1), 0),
    timeSlot: at(0x21) & 1 ? 2 : 1,
    talkGroup: readNumber(record, 0x14, 4),
    radioId: at(0x18),
    scanList: at(0x1b) === NONE ? null : at(0x1b),
    rxGroup: at(0x1c) === NONE ? null : at(0x1c),
  }
}

const channelsAndVfos = (image: D878Image): number[] => [...usedPlaces(image, CHANNELS), ...VFOS]

/** Whether this memory comes from a firmware where the channels have a color code of their own for transmitting. */
export const usesTxColorCodes = (image: D878Image): boolean =>
  channelsAndVfos(image).some((place) => {
    const code = byteAt(bytesAt(image, CHANNELS.record(place) + TX_COLOR_CODE, 1), 0)
    return code > 0 && code < 16
  })

/** For a radio that has them: a memory from an older firmware transmits with the color code it receives, as it did. */
export const withTxColorCodes = (image: D878Image): D878Image =>
  usesTxColorCodes(image)
    ? image
    : patchImage(image, channelsAndVfos(image).map((place) => [CHANNELS.record(place) + TX_COLOR_CODE, [byteAt(recordOf(image, CHANNELS, place), 0x20)]]))

/** True for a channel never programmed. */
export const isBlank = (image: D878Image, place: number): boolean => readBcd(recordOf(image, CHANNELS, place), 0) === null

/** Switches a channel on or off. It keeps its data; one never programmed gets some to start from. */
export const setChannelUsed = (image: D878Image, place: number, used: boolean): D878Image => {
  const start = CHANNELS.record(place)
  const filled = used && isBlank(image, place)
    ? patchImage(image, [
        [start, CHANNELS.blank],
        [CHANNELS.name(place), encodeName(`Channel ${place + 1}`)],
        [start + SECOND_PART, new Uint8Array(CHANNELS.length)],
        [start + TX_COLOR_CODE, [usesTxColorCodes(image) ? 1 : 0]],
      ])
    : image
  return setUsed(filled, CHANNELS, place, used)
}

export type ChannelErrors = Partial<Record<keyof Channel, Message>>

/** A frequency the radio can hold. */
export const isFrequency = (hz: number): boolean => hz % UNIT_HZ === 0 && BANDS.some(([min, max]) => hz >= min * 1_000_000 && hz <= max * 1_000_000)
const sameTone = (a: Tone, b: Tone): boolean => a.kind === b.kind && a.code === b.code

/** Checks a channel. A value as stored is accepted even when it is out of what the page knows. */
export const validateChannel = (image: D878Image, channel: Channel, stored: Channel): ChannelErrors => {
  const errors: ChannelErrors = {}
  const name = checkName(channel.name, stored.name)
  if (name) errors.name = name
  for (const key of ['rxHz', 'txHz'] as const) {
    if (channel[key] !== stored[key] && !isFrequency(channel[key])) {
      errors[key] = message('anytone/d878uvii:error.frequency')
    }
  }
  for (const key of ['rxTone', 'txTone'] as const) {
    const { kind, code } = channel[key]
    const known = kind === 'off' || (kind === 'ctcss' ? Number.isInteger(code) && code >= 0 && code <= CUSTOM_TONE : DCS.includes(code))
    if (!known && !sameTone(channel[key], stored[key])) errors[key] = message(kind === 'ctcss' ? 'error.tone' : 'error.dcs')
  }
  const codes = [
    ['powerCode', POWERS.length - 1, 0],
    ['squelchCode', SQUELCH_MODES.length - 1, 0],
    ['txPolicyCode', TX_POLICIES.length - 1, 0],
    ['colorCode', 15, 0],
    ['txColorCode', 15, 0],
    ['timeSlot', 2, 1],
  ] as const
  for (const [key, max, min] of codes) {
    const value = channel[key]
    if (value !== stored[key] && !(Number.isInteger(value) && value >= min && value <= max)) errors[key] = message('error.range', { min, max })
  }
  const references: [('talkGroup' | 'radioId' | 'scanList' | 'rxGroup'), Table][] = [
    ['talkGroup', TALK_GROUPS],
    ['radioId', RADIO_IDS],
    ['scanList', SCAN_LISTS],
    ['rxGroup', RX_GROUPS],
  ]
  for (const [key, table] of references) {
    const value = channel[key]
    if (value !== null && value !== stored[key] && !isUsed(image, table, value)) errors[key] = message('error.option')
  }
  return errors
}

/** Changes a channel. Fails, changing nothing, when it is not valid. */
export const writeChannel = (image: D878Image, place: number, channel: Channel): Result<D878Image> => {
  const stored = readChannel(image, place)
  const wrong = Object.values(validateChannel(image, channel, stored))[0]
  if (wrong) {
    return fail(wrong)
  }
  const record = recordOf(image, CHANNELS, place).slice()
  const setBits = (i: number, mask: number, value: number): void => {
    record[i] = (byteAt(record, i) & ~mask) | (value & mask)
  }
  if (channel.name !== stored.name) {
    record.set(encodeName(channel.name), 0x23)
  }
  if (channel.rxHz !== stored.rxHz) {
    record.set(bcdBytes(channel.rxHz / UNIT_HZ), 0)
  }
  const shift = channel.txHz - channel.rxHz
  if (shift !== stored.txHz - stored.rxHz) {
    setBits(8, 0xc0, (shift === 0 ? 0 : shift > 0 ? 1 : 2) << 6)
    // A simplex channel keeps the offset it had: the radio does not use it.
    if (shift !== 0) record.set(bcdBytes(Math.abs(shift) / UNIT_HZ), 4)
  }
  setBits(8, 0x1f, (channel.wide ? 0x10 : 0) | (channel.powerCode << 2) | CHANNEL_TYPES.indexOf(channel.type))
  setBits(9, 0x20, channel.rxOnly ? 0x20 : 0)
  for (const [key, shiftBits, ctcss, dcs] of [['rxTone', 0, 0x0b, 0x0e], ['txTone', 2, 0x0a, 0x0c]] as const) {
    const { kind, code } = channel[key]
    if (!sameTone(channel[key], stored[key])) {
      setBits(9, 3 << shiftBits, (kind === 'off' ? 0 : kind === 'ctcss' ? 1 : 2) << shiftBits)
      if (kind === 'ctcss') record[ctcss] = code
      else if (kind !== 'off') record.set(numberBytes(code + (kind === 'dcsInverted' ? DCS_INVERTED : 0), 2), dcs)
    }
  }
  setBits(0x19, 0x70, channel.squelchCode << 4)
  setBits(0x1a, 0x03, channel.txPolicyCode)
  record[0x20] = channel.colorCode
  setBits(0x21, 0x01, channel.timeSlot === 2 ? 1 : 0)
  record.set(numberBytes(channel.talkGroup, 4), 0x14)
  record[0x18] = channel.radioId
  record[0x1b] = channel.scanList ?? NONE
  record[0x1c] = channel.rxGroup ?? NONE
  const start = CHANNELS.record(place)
  return ok(patchImage(image, [[start, record], ...(channel.txColorCode === stored.txColorCode ? [] : [[start + TX_COLOR_CODE, [channel.txColorCode]] as const])]))
}
