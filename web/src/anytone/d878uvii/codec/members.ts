// Zones and scan lists, which hold channels, receive groups, which hold talk groups, and the zones of the roaming.

import { bytesAt, numberBytes, patchImage, readNumber, type Area, type D878Image, type Patch } from './image'
import { addAt, CHANNELS, recordOf, removeAll, ROAMING_CHANNELS, ROAMING_ZONES, RX_GROUPS, SCAN_LISTS, TALK_GROUPS, ZONES, type Table } from './tables'

export interface ListKind {
  table: Table
  /** What its members are. */
  of: Table
  max: number
  /** Where the members are in the record, and the bytes of each. */
  offset: number
  size: 1 | 2 | 4
  /** Everything stored about these lists. */
  areas: readonly Area[]
}

/** The position, in each zone, of the channels selected on sides A and B. */
const SELECTED = [0x2500100, 0x2500300] as const
/** The same for the startup, a byte each: the zone, and the position of the channel, or 0xFF for the VFO. */
const STARTUP = [[0x25000d8, 0x25000da], [0x25000d9, 0x25000db]] as const

/** The zones that the radio does not show. */
export const HIDDEN_ZONES = { count: ZONES.count, inUse: 0x24c1360, usedBit: 1 } as const

export const ZONE_KIND: ListKind = {
  table: ZONES,
  of: CHANNELS,
  max: 250,
  offset: 0,
  size: 2,
  areas: [[ZONES.inUse, 32], [HIDDEN_ZONES.inUse, 32], [0x1000000, 250 * 0x200], [0x2540000, 250 * 32], [SELECTED[0], 500], [SELECTED[1], 500]],
}
export const SCAN_KIND: ListKind = {
  table: SCAN_LISTS,
  of: CHANNELS,
  max: 50,
  offset: 0x20,
  size: 2,
  areas: [[SCAN_LISTS.inUse, 32], ...Array.from({ length: 16 }, (_, bank): Area => [SCAN_LISTS.record(bank * 16), 16 * 0x200])],
}
export const GROUP_KIND: ListKind = {
  table: RX_GROUPS,
  of: TALK_GROUPS,
  max: 64,
  offset: 0,
  size: 4,
  areas: [[RX_GROUPS.inUse, 32], [0x2980000, 250 * 0x200]],
}

export const ROAMING_KIND: ListKind = {
  table: ROAMING_ZONES,
  of: ROAMING_CHANNELS,
  max: 64,
  offset: 0,
  size: 1,
  areas: [[ROAMING_ZONES.inUse, 16], [0x1043000, 64 * 0x80]],
}

export const readMembers = (image: D878Image, kind: ListKind, place: number): number[] => {
  const record = recordOf(image, kind.table, place)
  const empty = 256 ** kind.size - 1
  return Array.from({ length: kind.max }, (_, i) => readNumber(record, kind.offset + i * kind.size, kind.size)).filter((member) => member !== empty)
}

export const writeMembers = (image: D878Image, kind: ListKind, place: number, members: readonly number[]): D878Image => {
  if (members.length > kind.max) {
    throw new RangeError(`${members.length} members in a list of ${kind.max}`)
  }
  const field = new Uint8Array(kind.max * kind.size).fill(0xff)
  members.forEach((member, i) => field.set(numberBytes(member, kind.size), i * kind.size))
  // The channels selected in a zone, now and at startup, stay the same ones, wherever they go.
  const before = kind === ZONE_KIND ? readMembers(image, kind, place) : []
  const positions = [
    ...SELECTED.map((start) => [start + place * 2, 2] as const),
    ...STARTUP.filter(([zone]) => bytesAt(image, zone, 1)[0] === place).map(([, channel]) => [channel, 1] as const),
  ]
  const selected = positions.flatMap(([address, size]): Patch[] => {
    const channel = before[readNumber(bytesAt(image, address, size), 0, size)]
    return channel === undefined ? [] : [[address, numberBytes(Math.max(0, members.indexOf(channel)), size)]]
  })
  return patchImage(image, [[kind.table.record(place) + kind.offset, field], ...selected])
}

/** Where a scan list transmits, in the order of the codes. */
export const SCAN_REVERTS = ['selected', 'selectedTalkBack', 'priority1', 'priority2', 'lastCalled', 'lastUsed', 'priority1TalkBack', 'priority2TalkBack'] as const
export const SCAN_PRIORITIES = ['off', 'first', 'second', 'both'] as const
/** The priority channel is the one selected on the radio. */
export const SELECTED_CHANNEL = -1

export interface ScanOptions {
  priorityCode: number
  /** Places of the priority channels, SELECTED_CHANNEL, or null for none. */
  first: number | null
  second: number | null
  revertCode: number
}

const NONE = 0xffff

export const readScanOptions = (image: D878Image, place: number): ScanOptions => {
  const record = recordOf(image, SCAN_LISTS, place)
  const channel = (offset: number): number | null => {
    const stored = readNumber(record, offset, 2)
    return stored === NONE ? null : stored - 1
  }
  return { priorityCode: readNumber(record, 1, 1), first: channel(2), second: channel(4), revertCode: readNumber(record, 0x0e, 1) }
}

export const writeScanOptions = (image: D878Image, place: number, { priorityCode, first, second, revertCode }: ScanOptions): D878Image => {
  const start = SCAN_LISTS.record(place)
  const channel = (value: number | null): number[] => numberBytes(value === null ? NONE : value + 1, 2)
  return patchImage(image, [[start + 1, [priorityCode, ...channel(first), ...channel(second)]], [start + 0x0e, [revertCode]]])
}

/** Takes out every zone, and leaves an empty one: the last zone is never removed. */
export const clearZones = (image: D878Image, name: string): D878Image =>
  patchImage(addAt(removeAll(image, ZONES), ZONES, 0, name), [
    [HIDDEN_ZONES.inUse, new Uint8Array(32)],
    ...SELECTED.map((start) => [start, new Uint8Array(ZONES.count * 2)] as const),
    ...STARTUP.filter(([, channel]) => bytesAt(image, channel, 1)[0] !== 0xff).map(([, channel]) => [channel, [0]] as const),
  ])
