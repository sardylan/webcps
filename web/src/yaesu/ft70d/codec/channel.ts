// FT-70D memory channels (doc/analysis/FT70D/ft70d-format.md). Each is a 32-byte record; the
// memories, PMS and skip-search lists also have a directory byte that says whether the channel is
// in use and how it is scanned. Only the bits whose meaning is known are written; every other
// bit keeps the value read.

import type { Duplex } from '../../../codec/duplex'
import { decodeName, encodeName, NAME_FIELD, NAME_LENGTH } from './charset'
import { checkFrequency, checkKhz, decodeKhz, encodeKhz, onGrid } from './frequency'
import { patchImage, type Ft70Image } from './image'
import { fail, message, ok, type Message, type Result } from '../../../codec/result'
import {
  DCS_POLARITIES,
  GRID_OF_STEP,
  MODES,
  POWERS,
  PR_TONE_CODES,
  RF_SQUELCH,
  SKIPS,
  SQUELCH_TYPES,
  STEPS,
  type Digital,
} from './tables'
import { CTCSS_TONES_HZ, DCS_CODES } from '../../../codec/tones'

export const RECORD_LENGTH = 32

/** A list of channels: where its records and directory bytes are, and how its slots are named. */
interface List {
  id: string
  count: number
  records: number
  /** Offset of the first directory byte, or null when the list has none (always in use). */
  directory: number | null
  label: (index: number) => string
}

const DIRECTORY = 10_240

/** The lists, in slot order: a slot is the index of a channel across all of them. */
export const LISTS: readonly List[] = [
  { id: 'memory', count: 900, records: 11_584, directory: DIRECTORY, label: (i) => String(i + 1) },
  // The PMS memories are the scan limits of 50 pairs, taken to alternate L1, U1, L2… as the radio
  // lists them (CHIRP).
  { id: 'pms', count: 100, records: 43_584, directory: DIRECTORY + 1000, label: (i) => `${i % 2 === 0 ? 'L' : 'U'}${Math.floor(i / 2) + 1}` },
  { id: 'skip', count: 99, records: 40_384, directory: DIRECTORY + 900, label: (i) => `S${i + 1}` },
  { id: 'home', count: 12, records: 4_288, directory: null, label: (i) => `H${i + 1}` },
]

export const SLOT_COUNT = LISTS.reduce((n, l) => n + l.count, 0)

const place = (slot: number): { list: List; index: number } => {
  let index = slot
  for (const list of LISTS) {
    if (index < list.count) {
      return { list, index }
    }
    index -= list.count
  }
  throw new RangeError(`no FT-70D slot ${slot}`)
}

export const listOf = (slot: number): string => place(slot).list.id
export const slotLabel = (slot: number): string => {
  const { list, index } = place(slot)
  return list.label(index)
}

const recordOffset = (slot: number): number => {
  const { list, index } = place(slot)
  return list.records + index * RECORD_LENGTH
}

const directoryOffset = (slot: number): number | null => {
  const { list, index } = place(slot)
  return list.directory === null ? null : list.directory + index
}

const DUPLEXES: readonly Duplex[] = ['simplex', 'minus', 'plus', 'split']

/** The record of a new memory, as the radio's defaults have it: 145.000 MHz, FM, 12.5 kHz, AMS. */
const NEW_RECORD = Uint8Array.of(
  0x05, 0x04, 0x14, 0x50, 0x00, 0xd0, 0x00, 0x00, ...new Array<number>(16).fill(0xff), 0x00, 0x06, 0x00, 0x0c, 0x00, 0x0d, 0x80, 0x18,
)

export interface Channel {
  slot: number
  /** In use (directory bit 0); always true for the home channels. */
  used: boolean
  /** False when the list has no directory byte: the channel cannot be switched off. */
  switchable: boolean
  /** False when the record holds no valid frequency (a slot never written). */
  valid: boolean
  rxHz: number
  duplex: Duplex
  /** Shift of a − or + channel, in hertz. */
  offsetHz: number
  /** Transmit frequency of a split channel, null otherwise. */
  txHz: number | null
  stepCode: number
  modeCode: number
  /** Narrow FM (half deviation, byte 0 bit 5). */
  narrow: boolean
  digital: Digital
  squelchCode: number
  toneIndex: number
  dcsIndex: number
  dcsPolarity: number
  prToneCode: number
  powerCode: number
  /** Memory skip (directory bits 3-2); 0 for the home channels. */
  skipCode: number
  rfSquelch: number
  attenuator: boolean
  /** CPU clock shift on this channel, against an internal spurious signal (byte 0 bit 4). */
  clockShift: boolean
  /** The radio picks the step from the frequency (byte 31 bit 4). */
  autoStep: boolean
  /** The radio picks FM or AM from the frequency (byte 31 bit 3). */
  autoMode: boolean
  /** The radio shows the name instead of the frequency (byte 0 bit 7). */
  showName: boolean
  name: string
  /** False when the name holds characters not known yet. */
  nameExact: boolean
  record: Uint8Array
}

const recordOf = (image: Ft70Image, slot: number): Uint8Array =>
  image.bytes.subarray(recordOffset(slot), recordOffset(slot) + RECORD_LENGTH)

const at = (bytes: Uint8Array, index: number): number => bytes[index] ?? 0

const directoryByte = (image: Ft70Image, slot: number): number | null => {
  const offset = directoryOffset(slot)
  return offset === null ? null : at(image.bytes, offset)
}

const digitalOf = (record: Uint8Array): Digital => {
  const group = (at(record, 5) >> 4) & 3
  if (group === 0) return 'analog'
  if (group === 2) return 'dn'
  if (group === 3) return 'vw'
  const start = at(record, 30) >> 6
  return start === 0 ? 'ams-dn' : start === 1 ? 'ams-vw' : 'ams-analog'
}

/** Byte 5 bits 5-4 and byte 30 bits 7-6 of a digital mode. */
const digitalBits = (digital: Digital, modeCode: number): { group: number; start: number } => {
  switch (digital) {
    case 'analog':
      return { group: 0, start: 0 }
    case 'dn':
      return { group: 2, start: 0 }
    case 'vw':
      return { group: 3, start: 1 }
    case 'ams-dn':
      return { group: 1, start: 0 }
    case 'ams-vw':
      return { group: 1, start: 1 }
    case 'ams-analog':
      return { group: 1, start: modeCode === 0 ? 2 : 3 }
  }
}

/** Decodes a record and its directory byte (null when the list has none). */
const decode = (slot: number, record: Uint8Array, dir: number | null): Channel => {
  const b0 = at(record, 0)
  const b1 = at(record, 1)
  const stepCode = b1 & 0x0f
  const rxKhz = decodeKhz(record.subarray(2, 5))
  const shiftKhz = decodeKhz(record.subarray(24, 27))
  const duplex = DUPLEXES[(b1 >> 4) & 3] ?? 'simplex'
  const name = decodeName(record.subarray(8, 8 + NAME_FIELD))
  const valid = rxKhz !== null && shiftKhz !== null
  return {
    slot,
    // An erased directory byte (0xFF) is taken as not in use.
    used: dir === null || (dir !== 0xff && (dir & 0x01) === 1),
    switchable: dir !== null,
    valid,
    rxHz: rxKhz === null ? 0 : onGrid(rxKhz, b0 & 0x03),
    duplex,
    offsetHz: duplex === 'split' || shiftKhz === null ? 0 : shiftKhz * 1_000,
    txHz: duplex === 'split' && shiftKhz !== null ? shiftKhz * 1_000 : null,
    stepCode,
    modeCode: b1 >> 6,
    narrow: (b0 & 0x20) !== 0,
    digital: digitalOf(record),
    squelchCode: at(record, 5) & 0x0f,
    toneIndex: at(record, 27),
    dcsIndex: at(record, 28),
    dcsPolarity: at(record, 29) >> 5,
    prToneCode: at(record, 29) & 0x1f,
    powerCode: at(record, 5) >> 6,
    skipCode: dir === null || dir === 0xff ? 0 : (dir >> 2) & 3,
    rfSquelch: at(record, 30) & 0x0f,
    attenuator: (at(record, 31) & 0x20) !== 0,
    clockShift: (b0 & 0x10) !== 0,
    autoStep: (at(record, 31) & 0x10) !== 0,
    autoMode: (at(record, 31) & 0x08) !== 0,
    showName: (b0 & 0x80) !== 0,
    name: name.text,
    nameExact: name.exact,
    record,
  }
}

/** Decodes one channel. */
export const readChannel = (image: Ft70Image, slot: number): Channel =>
  decode(slot, recordOf(image, slot).slice(), directoryByte(image, slot))

export const readChannels = (image: Ft70Image): Channel[] => Array.from({ length: SLOT_COUNT }, (_, slot) => readChannel(image, slot))

/** What the user edits. */
export interface ChannelEdit {
  rxHz: number
  duplex: Duplex
  offsetHz: number
  txHz: number
  stepCode: number
  modeCode: number
  narrow: boolean
  digital: Digital
  squelchCode: number
  toneIndex: number
  dcsIndex: number
  dcsPolarity: number
  prToneCode: number
  powerCode: number
  skipCode: number
  rfSquelch: number
  attenuator: boolean
  clockShift: boolean
  autoStep: boolean
  autoMode: boolean
  showName: boolean
  name: string
}

/** The edit of a channel as stored; a slot never written starts from the radio's defaults. */
export const editOf = (channel: Channel): ChannelEdit => {
  const c = channel.valid ? channel : { ...decode(channel.slot, NEW_RECORD.slice(), 0x03), skipCode: channel.skipCode }
  return {
    rxHz: c.rxHz,
    duplex: c.duplex,
    offsetHz: c.offsetHz,
    txHz: c.txHz ?? c.rxHz,
    stepCode: c.stepCode,
    modeCode: c.modeCode,
    narrow: c.narrow,
    digital: c.digital,
    squelchCode: c.squelchCode,
    toneIndex: c.toneIndex,
    dcsIndex: c.dcsIndex,
    dcsPolarity: c.dcsPolarity,
    prToneCode: c.prToneCode,
    powerCode: c.powerCode,
    skipCode: c.skipCode,
    rfSquelch: c.rfSquelch,
    attenuator: c.attenuator,
    clockShift: c.clockShift,
    autoStep: c.autoStep,
    autoMode: c.autoMode,
    showName: c.showName,
    name: c.name,
  }
}

export type EditErrors = Partial<Record<keyof ChannelEdit, Message>>

const inTable = (table: ReadonlyMap<number, unknown>, code: number, current?: number): boolean => table.has(code) || code === current
const inRange = (value: number, max: number): boolean => Number.isInteger(value) && value >= 0 && value <= max

/**
 * Checks an edit. A code as read from the channel (`current`) is accepted even when not in the
 * tables, so a channel can be saved without touching a value the editor does not know.
 */
export const validateEdit = (edit: ChannelEdit, current?: ChannelEdit): EditErrors => {
  const errors: EditErrors = {}
  const grid = GRID_OF_STEP[edit.stepCode] ?? 0
  const rx = checkFrequency(edit.rxHz, grid)
  if (!rx.ok) errors.rxHz = rx.error
  if (edit.duplex === 'split') {
    const tx = checkKhz(edit.txHz)
    if (!tx.ok) errors.txHz = tx.error
  } else {
    const offset = checkKhz(edit.offsetHz, 99_999_000)
    if (!offset.ok) errors.offsetHz = offset.error
  }
  if (!STEPS.has(edit.stepCode)) errors.stepCode = message('error.step')
  if (!inTable(MODES, edit.modeCode, current?.modeCode)) errors.modeCode = message('error.mode')
  if (!inTable(SQUELCH_TYPES, edit.squelchCode, current?.squelchCode)) errors.squelchCode = message('error.squelch')
  if (!(edit.toneIndex < CTCSS_TONES_HZ.length || edit.toneIndex === current?.toneIndex) || !inRange(edit.toneIndex, 255)) errors.toneIndex = message('error.tone')
  if (!(edit.dcsIndex < DCS_CODES.length || edit.dcsIndex === current?.dcsIndex) || !inRange(edit.dcsIndex, 255)) errors.dcsIndex = message('error.dcs')
  if (!inTable(DCS_POLARITIES, edit.dcsPolarity, current?.dcsPolarity) || !inRange(edit.dcsPolarity, 7)) errors.dcsPolarity = message('yaesu/ft70d:error.polarity')
  if (!(PR_TONE_CODES.includes(edit.prToneCode) || edit.prToneCode === current?.prToneCode) || !inRange(edit.prToneCode, 31)) errors.prToneCode = message('error.tone')
  if (!inTable(POWERS, edit.powerCode, current?.powerCode) || !inRange(edit.powerCode, 3)) errors.powerCode = message('error.power')
  if (!inTable(SKIPS, edit.skipCode, current?.skipCode) || !inRange(edit.skipCode, 3)) errors.skipCode = message('error.skip')
  if (!inTable(RF_SQUELCH, edit.rfSquelch, current?.rfSquelch) || !inRange(edit.rfSquelch, 15)) errors.rfSquelch = message('yaesu/ft70d:error.rfSquelch')
  if (edit.name !== current?.name && edit.name.length > NAME_LENGTH) errors.name = message('error.nameLength', { max: NAME_LENGTH })
  if (edit.name !== current?.name && encodeName(edit.name).some((b, i) => b === 0xff && i < edit.name.length)) {
    errors.name = message('yaesu/ft70d:error.nameCharacter')
  }
  return errors
}

const setBits = (byte: number, mask: number, value: number): number => (byte & ~mask & 0xff) | (value & mask)

/** Writes a channel and switches it on. Fails, changing nothing, when the edit is not valid. */
export const writeChannel = (image: Ft70Image, slot: number, edit: ChannelEdit): Result<Ft70Image> => {
  const channel = readChannel(image, slot)
  const current = channel.valid ? editOf(channel) : undefined
  const errors = validateEdit(edit, current)
  const first = Object.values(errors)[0]
  if (first !== undefined) {
    return fail(first)
  }
  const record = channel.valid ? channel.record.slice() : NEW_RECORD.slice()
  const grid = GRID_OF_STEP[edit.stepCode] ?? 0
  const { group, start } = digitalBits(edit.digital, edit.modeCode)
  const keepDigital = current?.digital === edit.digital && current.modeCode === edit.modeCode
  record[0] = setBits(at(record, 0), 0xbf, (edit.showName ? 0x80 : 0) | (edit.narrow ? 0x20 : 0) | (edit.clockShift ? 0x10 : 0) | (grid << 2) | grid)
  record[1] = (edit.modeCode << 6) | (DUPLEXES.indexOf(edit.duplex) << 4) | edit.stepCode
  record.set(encodeKhz(Math.floor(edit.rxHz / 1_000)), 2)
  record[5] = (edit.powerCode << 6) | ((keepDigital ? (at(record, 5) >> 4) & 3 : group) << 4) | edit.squelchCode
  if (edit.name !== current?.name) {
    record.set(encodeName(edit.name), 8)
  }
  record.set(encodeKhz(Math.floor((edit.duplex === 'split' ? edit.txHz : edit.offsetHz) / 1_000)), 24)
  record[27] = edit.toneIndex
  record[28] = edit.dcsIndex
  record[29] = (edit.dcsPolarity << 5) | edit.prToneCode
  record[30] = setBits(at(record, 30), 0xcf, ((keepDigital ? at(record, 30) >> 6 : start) << 6) | edit.rfSquelch)
  record[31] = setBits(at(record, 31), 0x38, (edit.attenuator ? 0x20 : 0) | (edit.autoStep ? 0x10 : 0) | (edit.autoMode ? 0x08 : 0))

  const patches = [{ offset: recordOffset(slot), bytes: record }]
  const dirOffset = directoryOffset(slot)
  if (dirOffset !== null) {
    const dir = at(image.bytes, dirOffset)
    const base = dir === 0xff ? 0 : dir
    patches.push({ offset: dirOffset, bytes: Uint8Array.of(setBits(base, 0x0f, 0x03 | (edit.skipCode << 2))) })
  }
  return ok(patchImage(image, patches))
}

/**
 * Switches a channel on or off. Off keeps the record, so the channel comes back unchanged; a
 * slot never written is switched on with the radio's default record.
 */
export const setEnabled = (image: Ft70Image, slot: number, enabled: boolean): Ft70Image => {
  const dirOffset = directoryOffset(slot)
  if (dirOffset === null) {
    return image
  }
  const dir = at(image.bytes, dirOffset)
  const base = dir === 0xff ? 0 : dir
  const patches = [{ offset: dirOffset, bytes: Uint8Array.of(enabled ? base | 0x03 : base & ~0x01 & 0xff) }]
  if (enabled && !readChannel(image, slot).valid) {
    patches.push({ offset: recordOffset(slot), bytes: NEW_RECORD.slice() })
  }
  return patchImage(image, patches)
}

/** What puts the channel of a slot in another slot of its list: every byte goes with it. */
export const slotPatches = (image: Ft70Image, from: number, to: number): { offset: number; bytes: Uint8Array }[] => {
  const [source, target] = [directoryOffset(from), directoryOffset(to)]
  return [
    { offset: recordOffset(to), bytes: recordOf(image, from).slice() },
    ...(source === null || target === null ? [] : [{ offset: target, bytes: Uint8Array.of(at(image.bytes, source)) }]),
  ]
}

/** What makes a slot one never used, as the radio has them. */
export const emptySlot = (slot: number): { offset: number; bytes: Uint8Array }[] => {
  const offset = directoryOffset(slot)
  return offset === null ? [] : [{ offset: recordOffset(slot), bytes: new Uint8Array(RECORD_LENGTH).fill(0xff) }, { offset, bytes: Uint8Array.of(0) }]
}

/** Puts back the record and directory byte of a slot as they are in `source`. */
export const restoreChannel = (image: Ft70Image, source: Ft70Image, slot: number): Ft70Image => {
  const patches = [{ offset: recordOffset(slot), bytes: recordOf(source, slot).slice() }]
  const dirOffset = directoryOffset(slot)
  if (dirOffset !== null) {
    patches.push({ offset: dirOffset, bytes: Uint8Array.of(at(source.bytes, dirOffset)) })
  }
  return patchImage(image, patches)
}

export const isChanged = (a: Ft70Image, b: Ft70Image, slot: number): boolean => {
  if (directoryByte(a, slot) !== directoryByte(b, slot)) {
    return true
  }
  const ra = recordOf(a, slot)
  const rb = recordOf(b, slot)
  return ra.some((byte, i) => byte !== rb[i])
}
