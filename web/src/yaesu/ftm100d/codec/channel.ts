// Memory channel records (doc/analysis/FTM100D/ftm100d-dat-format.md §3).
// Only the bits whose meaning is known are written; every other bit keeps the value read.

import type { Duplex } from '../../../codec/duplex'
import { checkOrder } from '../../../codec/order'
import { decodeName, encodeName, NAME_LENGTH, NAME_PAD } from './charset'
import { checkFrequency, decodeFrequency, encodeFrequency } from './frequency'
import { patchImage, type RadioImage } from './image'
import { fail, message, ok, type Message, type Result } from '../../../codec/result'
import { MODES, STEPS } from './tables'
import { CTCSS_TONES_HZ, DCS_CODES } from '../../../codec/tones'

export const RECORD_LENGTH = 16

/** Slots per side of the radio: 500 memories and 18 PMS memories. */
export const SLOTS_PER_BANK = 518
export const MEMORIES_PER_BANK = 500
export const SLOT_COUNT = 2 * SLOTS_PER_BANK

/** Shift offsets are stored in units of this. */
export const OFFSET_UNIT_HZ = 50_000
/** Offsets are a 16-bit count of units (bytes 12-13); the editor allows up to 99.95 MHz. */
export const MAX_OFFSET_HZ = 1_999 * OFFSET_UNIT_HZ


const DUPLEX_CODES: ReadonlyMap<Duplex, number> = new Map([
  ['simplex', 0],
  ['minus', 2],
  ['plus', 3],
  ['split', 4],
])

const DUPLEX_BY_CODE: ReadonlyMap<number, Duplex> = new Map(
  [...DUPLEX_CODES].map(([d, c]): [number, Duplex] => [c, d]),
)

export type Bank = 'A' | 'B'

export interface SlotId {
  bank: Bank
  /** 1–500 for memories, 1–18 for PMS memories. */
  number: number
  pms: boolean
}

export const slotId = (slot: number): SlotId => {
  const index = slot % SLOTS_PER_BANK
  const pms = index >= MEMORIES_PER_BANK
  return {
    bank: slot < SLOTS_PER_BANK ? 'A' : 'B',
    number: pms ? index - MEMORIES_PER_BANK + 1 : index + 1,
    pms,
  }
}

/**
 * Label of a slot as the radio shows it, for example "B-12", or "A-LP2" / "A-UP2" for the
 * lower and upper limits of PMS pair 2. The PMS slots are taken to alternate LP1, UP1, LP2…:
 * not confirmed yet (doc/analysis/FTM100D/ftm100d-dat-format.md §8, test 1).
 */
export const slotLabel = (slot: number): string => {
  const id = slotId(slot)
  if (!id.pms) {
    return `${id.bank}-${id.number}`
  }
  const pair = Math.ceil(id.number / 2)
  return `${id.bank}-${id.number % 2 === 1 ? 'LP' : 'UP'}${pair}`
}

export interface Channel {
  slot: number
  used: boolean
  /** Band code, from the frequency (bits 2-0 of byte 0). */
  band: number
  rxHz: number
  /** Null when the record holds a shift code with no known meaning. */
  duplex: Duplex | null
  duplexCode: number
  offsetHz: number
  /** Transmit frequency of an odd-split channel, null otherwise. */
  txHz: number | null
  toneIndex: number
  /** Squelch type (byte 5, bits 6-4): see SQUELCH_TYPES. */
  squelchCode: number
  /** Index in DCS_CODES (byte 10, bits 6-0). */
  dcsIndex: number
  /** CPU clock shift on this channel, against an internal spurious signal (byte 10, bit 7). */
  clockShift: boolean
  /** Tone of the PR FREQ squelch type, in units of 100 Hz (byte 11, bits 4-0): see PR_TONE_CODES. */
  prToneCode: number
  /** TX power (byte 9, bits 7-6): see POWERS. */
  powerCode: number
  /** Memory skip (byte 0, bits 6-5): see SKIPS. */
  skipCode: number
  stepCode: number
  modeCode: number
  name: string
  /** False when the name holds characters not known yet. */
  nameExact: boolean
  record: Uint8Array
}

const recordOffset = (image: RadioImage, slot: number): number =>
  image.layout.channelBase + slot * RECORD_LENGTH

const nameOffset = (image: RadioImage, slot: number): number =>
  image.layout.nameBase + slot * NAME_LENGTH

const recordOf = (image: RadioImage, slot: number): Uint8Array =>
  image.bytes.subarray(recordOffset(image, slot), recordOffset(image, slot) + RECORD_LENGTH)

const nameFieldOf = (image: RadioImage, slot: number): Uint8Array =>
  image.bytes.subarray(nameOffset(image, slot), nameOffset(image, slot) + NAME_LENGTH)

const byteAt = (record: Uint8Array, index: number): number => record[index] ?? 0

/** Decodes one channel. */
export const readChannel = (image: RadioImage, slot: number): Channel => {
  const record = recordOf(image, slot).slice()
  const name = decodeName(nameFieldOf(image, slot))
  const duplexCode = byteAt(record, 1) & 0x07
  const duplex = DUPLEX_BY_CODE.get(duplexCode) ?? null
  return {
    slot,
    used: (byteAt(record, 0) & 0x80) !== 0,
    band: byteAt(record, 0) & 0x07,
    rxHz: decodeFrequency(record.subarray(2, 5)),
    duplex,
    duplexCode,
    offsetHz: ((byteAt(record, 12) << 8) | byteAt(record, 13)) * OFFSET_UNIT_HZ,
    txHz: duplex === 'split' ? decodeFrequency(record.subarray(6, 9)) : null,
    toneIndex: byteAt(record, 9) & 0x3f,
    squelchCode: byteAt(record, 5) >> 4,
    dcsIndex: byteAt(record, 10) & 0x7f,
    clockShift: (byteAt(record, 10) & 0x80) !== 0,
    prToneCode: byteAt(record, 11) & 0x1f,
    powerCode: byteAt(record, 9) >> 6,
    skipCode: (byteAt(record, 0) >> 5) & 0x03,
    stepCode: byteAt(record, 5) & 0x0f,
    modeCode: (byteAt(record, 1) >> 4) & 0x03,
    name: name.text,
    nameExact: name.exact,
    record,
  }
}

/** Decodes every slot. */
export const readChannels = (image: RadioImage): Channel[] =>
  Array.from({ length: SLOT_COUNT }, (_, slot) => readChannel(image, slot))

/** The values of a channel that the editor changes. */
export interface ChannelEdit {
  /** Programmed bit: a disabled channel keeps its data but the radio ignores it. */
  enabled: boolean
  name: string
  rxHz: number
  duplex: Duplex
  offsetHz: number
  /** Used only when duplex is "split". */
  txHz: number
  toneIndex: number
  squelchCode: number
  dcsIndex: number
  clockShift: boolean
  prToneCode: number
  powerCode: number
  skipCode: number
  stepCode: number
  modeCode: number
}

export type EditErrors = Partial<Record<keyof ChannelEdit, Message>>

/** The editor's starting values for a channel. */
export const editOf = (channel: Channel): ChannelEdit => ({
  // A slot never programmed (no name, not enabled) is opened to be programmed.
  enabled: channel.used || channel.name === '',
  name: channel.name,
  rxHz: channel.rxHz,
  duplex: channel.duplex ?? 'simplex',
  offsetHz: channel.offsetHz,
  txHz: channel.txHz ?? channel.rxHz,
  toneIndex: channel.toneIndex,
  squelchCode: channel.squelchCode,
  dcsIndex: channel.dcsIndex,
  clockShift: channel.clockShift,
  prToneCode: channel.prToneCode,
  powerCode: channel.powerCode,
  skipCode: channel.skipCode,
  stepCode: channel.stepCode,
  modeCode: channel.modeCode,
})

/** Band code of a frequency (§5.4 of the format notes; limits likely, not confirmed). */
export const bandOf = (hz: number): number =>
  hz < 137_000_000 ? 0 : hz < 174_000_000 ? 1 : hz < 400_000_000 ? 2 : hz < 480_000_000 ? 3 : 4

const errorOf = <T>(r: Result<T>): Message | undefined => (r.ok ? undefined : r.error)

const inBits = (value: number, bits: number): boolean =>
  Number.isInteger(value) && value >= 0 && value < 1 << bits

const checkOffset = (hz: number): Result<number> =>
  !Number.isInteger(hz) || hz < 0 || hz > MAX_OFFSET_HZ
    ? fail('error.mhzRange', { min: 0, max: MAX_OFFSET_HZ / 1_000_000 })
    : hz % OFFSET_UNIT_HZ !== 0
      ? fail('yaesu/ftm100d:error.offsetStep')
      : ok(hz)

/**
 * Checks the values of an edit. `keptName` is the name already stored: it is accepted as is
 * even if it holds characters the editor cannot write.
 */
export const validateEdit = (edit: ChannelEdit, keptName?: string): EditErrors => {
  const errors: EditErrors = {
    name: edit.name === keptName ? undefined : errorOf(encodeName(edit.name)),
    rxHz: errorOf(checkFrequency(edit.rxHz)),
    offsetHz:
      edit.duplex === 'minus' || edit.duplex === 'plus' ? errorOf(checkOffset(edit.offsetHz)) : undefined,
    txHz: edit.duplex === 'split' ? errorOf(checkFrequency(edit.txHz)) : undefined,
    toneIndex:
      Number.isInteger(edit.toneIndex) && edit.toneIndex >= 0 && edit.toneIndex < CTCSS_TONES_HZ.length
        ? undefined
        : message('error.tone'),
    dcsIndex:
      Number.isInteger(edit.dcsIndex) && edit.dcsIndex >= 0 && edit.dcsIndex < DCS_CODES.length
        ? undefined
        : message('error.dcs'),
    // Codes not in the tables are kept as read, so only the width of the field is checked.
    squelchCode: inBits(edit.squelchCode, 4) ? undefined : message('error.squelch'),
    prToneCode: inBits(edit.prToneCode, 5) ? undefined : message('error.tone'),
    powerCode: inBits(edit.powerCode, 2) ? undefined : message('error.power'),
    skipCode: inBits(edit.skipCode, 2) ? undefined : message('error.skip'),
    stepCode: STEPS.has(edit.stepCode) ? undefined : message('error.step'),
    modeCode: MODES.has(edit.modeCode) ? undefined : message('error.mode'),
  }
  return Object.fromEntries(Object.entries(errors).filter(([, v]) => v !== undefined))
}

const buildRecord = (previous: Uint8Array, edit: ChannelEdit, named: boolean): Uint8Array => {
  const record = previous.slice()
  const duplexCode = DUPLEX_CODES.get(edit.duplex) ?? 0
  record[0] =
    (edit.enabled ? 0x80 : 0) | (edit.skipCode << 5) | (byteAt(previous, 0) & 0x18) | bandOf(edit.rxHz)
  record[1] = (byteAt(previous, 1) & 0xc8) | (edit.modeCode << 4) | duplexCode
  record.set(encodeFrequency(edit.rxHz, previous.subarray(2, 5)), 2)
  record[5] = (edit.squelchCode << 4) | edit.stepCode
  record.set(
    edit.duplex === 'split' ? encodeFrequency(edit.txHz, previous.subarray(6, 9)) : new Uint8Array(3),
    6,
  )
  record[9] = (edit.powerCode << 6) | edit.toneIndex
  record[10] = (edit.clockShift ? 0x80 : 0) | edit.dcsIndex
  record[11] = (named ? 0x80 : 0) | (byteAt(previous, 11) & 0x60) | edit.prToneCode
  if (edit.duplex === 'minus' || edit.duplex === 'plus') {
    const units = edit.offsetHz / OFFSET_UNIT_HZ
    record[12] = units >> 8
    record[13] = units & 0xff
  }
  return record
}

/**
 * Writes a channel. Returns the new image, or the first problem when the edit is not valid.
 * A name equal to the stored one is kept byte for byte.
 */
export const writeChannel = (image: RadioImage, slot: number, edit: ChannelEdit): Result<RadioImage> => {
  const current = readChannel(image, slot)
  const keptName = current.name
  const errors = Object.values(validateEdit(edit, keptName))
  const firstError = errors[0]
  if (firstError) {
    return fail(firstError)
  }
  const nameField: Result<Uint8Array> =
    edit.name === keptName ? ok(nameFieldOf(image, slot).slice()) : encodeName(edit.name)
  if (!nameField.ok) {
    return nameField
  }
  return ok(
    patchImage(image, [
      {
        offset: recordOffset(image, slot),
        bytes: buildRecord(current.record, edit, edit.name.trim() !== ''),
      },
      { offset: nameOffset(image, slot), bytes: nameField.value },
    ]),
  )
}

/**
 * Enables or disables a channel: only the programmed bit changes, so a disabled channel keeps
 * its frequency, name and settings and comes back unchanged when enabled again.
 */
export const setEnabled = (image: RadioImage, slot: number, enabled: boolean): RadioImage => {
  const record = recordOf(image, slot).slice()
  record[0] = (byteAt(record, 0) & 0x7f) | (enabled ? 0x80 : 0)
  return patchImage(image, [{ offset: recordOffset(image, slot), bytes: record }])
}

/** Puts back a channel's record and name as they are in another image (the loaded file). */
export const restoreChannel = (image: RadioImage, source: RadioImage, slot: number): RadioImage =>
  patchImage(image, [
    { offset: recordOffset(image, slot), bytes: recordOf(source, slot).slice() },
    { offset: nameOffset(image, slot), bytes: nameFieldOf(source, slot).slice() },
  ])

/** True when a slot's record or name differs between two images. */
export const isChanged = (a: RadioImage, b: RadioImage, slot: number): boolean => {
  const same = (x: Uint8Array, y: Uint8Array): boolean => x.every((v, i) => v === y[i])
  return !(same(recordOf(a, slot), recordOf(b, slot)) && same(nameFieldOf(a, slot), nameFieldOf(b, slot)))
}

/** A slot never programmed: 144.000 MHz, FM, not in use; it has no name. */
const EMPTY_RECORD = Uint8Array.of(0x01, 0x00, 0x01, 0x44, 0x00, 0x04, 0x00, 0x00, 0x00, 0x0c, 0x00, 0x0f, 0x00, 0x0c, 0x00, 0x00)

/** True for a slot not in use that holds no name and nothing else than one never programmed. */
export const isEmpty = (channel: Channel): boolean =>
  channel.name === '' && channel.nameExact && channel.record.every((byte, i) => byte === EMPTY_RECORD[i])

/** Memories and PMS memories do not trade places. */
export const groupOf = (slot: number): string => {
  const { bank, pms } = slotId(slot)
  return `${bank}${pms ? ' PMS' : ''}`
}

/**
 * Puts in each of `slots` the channel that is in the same place of `from`: the same slots, in another order. No
 * setting known here refers to a memory by its number.
 */
export const orderChannels = (image: RadioImage, slots: readonly number[], from: readonly number[]): RadioImage => {
  checkOrder(slots, from)
  return patchImage(
    image,
    slots.flatMap((slot, i) => [
      { offset: recordOffset(image, slot), bytes: recordOf(image, from[i] ?? slot).slice() },
      { offset: nameOffset(image, slot), bytes: nameFieldOf(image, from[i] ?? slot).slice() },
    ]),
  )
}

/** Leaves the slots as ones never programmed. */
export const removeChannels = (image: RadioImage, slots: readonly number[]): RadioImage =>
  patchImage(
    image,
    slots.flatMap((slot) => [
      { offset: recordOffset(image, slot), bytes: EMPTY_RECORD },
      { offset: nameOffset(image, slot), bytes: new Uint8Array(NAME_LENGTH).fill(NAME_PAD) },
    ]),
  )

export const restoreChannels = (image: RadioImage, source: RadioImage, slots: readonly number[]): RadioImage =>
  slots.filter((slot) => isChanged(source, image, slot)).reduce((next, slot) => restoreChannel(next, source, slot), image)
