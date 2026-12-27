// The radio's tables: a fixed number of places each, and a bit for each place that tells whether it is in use.
// Everything refers to an item by its place, from 0, so an item never moves; new ones take the first free place.

import { fail, ok, type Result } from '../../../codec/result'
import { byteAt, bytesAt, inBanks, patchImage, type D878Image, type Patch } from './image'
import { checkName, decodeName, encodeName, NAME_LENGTH } from './name'

export interface Table {
  count: number
  /** Address of the bits, the lowest of each byte first. */
  inUse: number
  /** The bit of a place in use. */
  usedBit: 0 | 1
  record: (place: number) => number
  length: number
  name: (place: number) => number
  /** The bytes of the name, when it is not in the record. */
  nameLength?: number
  /** A new record, without its name. */
  blank: ArrayLike<number>
}

const each = (start: number, step: number) => (place: number): number => start + place * step
const shifted = (record: (place: number) => number, by: number) => (place: number): number => record(place) + by

const channel = inBanks(0x800000, 128, 64)
/** 145.500 MHz, analog, narrow, low power, no tones, scan list or receive group; radio ID and talk group 1. */
const NEW_CHANNEL = Object.assign(new Uint8Array(64), { 0: 0x14, 1: 0x55, 0x10: 0xcf, 0x11: 0x09, 0x1b: 0xff, 0x1c: 0xff, 0x20: 1 })
export const CHANNELS: Table = {
  count: 4_000,
  inUse: 0x24c1500,
  usedBit: 1,
  record: channel,
  length: 64,
  name: shifted(channel, 0x23),
  blank: NEW_CHANNEL,
}

const scanList = inBanks(0x1080000, 16, 0x200)
/** Priority off, no priority channels, the usual times, 50 empty members. */
const NEW_SCAN_LIST = new Uint8Array(0x90).fill(0xff, 0x20, 0x84)
NEW_SCAN_LIST.set([0, 0, 0xff, 0xff, 0xff, 0xff, 15, 0, 25, 0, 29, 0, 29, 0])
export const SCAN_LISTS: Table = {
  count: 250,
  inUse: 0x24c1340,
  usedBit: 1,
  record: scanList,
  length: 0x90,
  name: shifted(scanList, 0x0f),
  blank: NEW_SCAN_LIST,
}

export const ZONES: Table = {
  count: 250,
  inUse: 0x24c1300,
  usedBit: 1,
  record: each(0x1000000, 0x200),
  length: 0x200,
  name: each(0x2540000, 32),
  nameLength: 32,
  blank: new Uint8Array(0x200).fill(0xff),
}

const rxGroup = each(0x2980000, 0x200)
export const RX_GROUPS: Table = {
  count: 250,
  inUse: 0x25c0b10,
  usedBit: 1,
  record: rxGroup,
  length: 0x120,
  name: shifted(rxGroup, 0x100),
  blank: new Uint8Array(0x120).fill(0xff, 0, 0x100),
}

const talkGroup = inBanks(0x2680000, 1_000, 100)
/** Record: type, name, ID, call alert. */
export const TALK_GROUPS: Table = {
  count: 10_000,
  inUse: 0x2640000,
  usedBit: 0,
  record: talkGroup,
  length: 100,
  name: shifted(talkGroup, 1),
  blank: Uint8Array.of(1, ...new Uint8Array(99)),
}

const radioId = each(0x2580000, 32)
export const RADIO_IDS: Table = {
  count: 250,
  inUse: 0x24c1320,
  usedBit: 1,
  record: radioId,
  length: 32,
  name: shifted(radioId, 5),
  blank: new Uint8Array(32),
}

const roamingChannel = each(0x1040000, 32)
/** 145.500 MHz, with any color code and time slot. */
const NEW_ROAMING_CHANNEL = Object.assign(new Uint8Array(32), [0x14, 0x55, 0, 0, 0x14, 0x55, 0, 0, 16, 2])
export const ROAMING_CHANNELS: Table = {
  count: 250,
  inUse: 0x1042000,
  usedBit: 1,
  record: roamingChannel,
  length: 32,
  name: shifted(roamingChannel, 0x0a),
  blank: NEW_ROAMING_CHANNEL,
}

const roamingZone = each(0x1043000, 0x80)
export const ROAMING_ZONES: Table = {
  count: 64,
  inUse: 0x1042080,
  usedBit: 1,
  record: roamingZone,
  length: 0x80,
  name: shifted(roamingZone, 0x40),
  blank: new Uint8Array(0x80).fill(0xff, 0, 0x40),
}

/** Whatever has a bit for each place. */
type Bits = Pick<Table, 'count' | 'inUse' | 'usedBit'>

export const isUsed = (image: D878Image, table: Bits, place: number): boolean =>
  place >= 0 &&
  place < table.count &&
  ((byteAt(bytesAt(image, table.inUse + (place >> 3), 1), 0) >> (place & 7)) & 1) === table.usedBit

/** The places in use, in order. */
export const usedPlaces = (image: D878Image, table: Bits): number[] =>
  Array.from({ length: table.count }, (_, place) => place).filter((place) => isUsed(image, table, place))

export const setUsed = (image: D878Image, table: Bits, place: number, used: boolean): D878Image => {
  const address = table.inUse + (place >> 3)
  const bit = 1 << (place & 7)
  const old = byteAt(bytesAt(image, address, 1), 0)
  return patchImage(image, [[address, [used === (table.usedBit === 1) ? old | bit : old & ~bit]]])
}

export const recordOf = (image: D878Image, table: Table, place: number): Uint8Array => bytesAt(image, table.record(place), table.length)

export const readName = (image: D878Image, table: Table, place: number): string => decodeName(bytesAt(image, table.name(place), NAME_LENGTH))

/** The names of the items in use, by place. */
export const readNames = (image: D878Image, table: Table): Map<number, string> =>
  new Map(usedPlaces(image, table).map((place) => [place, readName(image, table, place)]))

export const rename = (image: D878Image, table: Table, place: number, name: string): Result<D878Image> => {
  const stored = readName(image, table, place)
  const wrong = checkName(name, stored)
  return wrong ? fail(wrong) : ok(name === stored ? image : patchImage(image, [[table.name(place), encodeName(name, table.nameLength)]]))
}

/** The first place not in use, or null when the table is full. */
export const freePlace = (image: D878Image, table: Table): number | null =>
  Array.from({ length: table.count }, (_, place) => place).find((place) => !isUsed(image, table, place)) ?? null

/** Puts a new item in a place not in use. */
export const addAt = (image: D878Image, table: Table, place: number, name: string): D878Image =>
  setUsed(patchImage(image, [[table.record(place), table.blank], [table.name(place), encodeName(name, table.nameLength)]]), table, place, true)

/** What makes the place of an item one never used. */
const emptied = (table: Table, place: number): Patch[] =>
  [[table.record(place), table.length] as const, [table.name(place), table.nameLength ?? NAME_LENGTH] as const].map(([address, length]) => [
    address,
    new Uint8Array(length).fill(0xff),
  ])

/** Takes an item out, leaving its place as one never used. Nothing may refer to it (references.ts). */
export const removeAt = (image: D878Image, table: Table, place: number): D878Image =>
  setUsed(patchImage(image, emptied(table, place)), table, place, false)

/** Takes every item out, also what is left in places not in use. */
export const removeAll = (image: D878Image, table: Table): D878Image => {
  const bits = bytesAt(image, table.inUse, Math.ceil(table.count / 8)).slice()
  const places = Array.from({ length: table.count }, (_, place) => place)
  for (const place of places) {
    const bit = 1 << (place & 7)
    const old = byteAt(bits, place >> 3)
    bits[place >> 3] = table.usedBit === 1 ? old & ~bit : old | bit
  }
  return patchImage(image, [...places.flatMap((place) => emptied(table, place)), [table.inUse, bits]])
}
