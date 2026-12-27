// The talk groups (which may also be single radios), and the radio's own IDs: a name and a DMR ID each.

import { MAX_DMR_ID } from '../../../codec/radioIds'
import { fail, message, ok, type Result } from '../../../codec/result'
import { bcdBytes, byteAt, bytesAt, numberBytes, patchImage, readBcd, readNumber, type Area, type D878Image } from './image'
import { addAt, RADIO_IDS, readName, recordOf, removeAll, removeAt, rename, TALK_GROUPS, usedPlaces, type Table } from './tables'

export interface EntryKind {
  table: Table
  /** Where the DMR ID is in the record. */
  idOffset: number
  areas: readonly Area[]
}

/** Every talk group in use, in the order the radio shows them. */
const ORDER = 0x2600000
/** Every talk group by its ID, sorted, so that the radio finds the one it hears. */
const BY_ID = 0x4800000
const EMPTY = 0xffffffff

export const TALK_GROUP_KIND: EntryKind = {
  table: TALK_GROUPS,
  idOffset: 0x23,
  areas: [
    [TALK_GROUPS.inUse, TALK_GROUPS.count / 8],
    [ORDER, (TALK_GROUPS.count + 4) * 4],
    [BY_ID, TALK_GROUPS.count * 8],
    ...Array.from({ length: 10 }, (_, bank): Area => [TALK_GROUPS.record(bank * 1_000), 1_000 * 100]),
  ],
}
export const RADIO_ID_KIND: EntryKind = { table: RADIO_IDS, idOffset: 0, areas: [[RADIO_IDS.inUse, 32], [0x2580000, 250 * 32]] }

/** In the order of their codes. */
export const CALL_TYPES = ['private', 'group', 'all'] as const
const GROUP = CALL_TYPES.indexOf('group')

export interface Entry {
  place: number
  name: string
  dmrId: number
  /** Of a talk group: a place in CALL_TYPES. */
  typeCode: number
}

export const readEntry = (image: D878Image, { table, idOffset }: EntryKind, place: number): Entry => {
  const record = recordOf(image, table, place)
  return {
    place,
    name: readName(image, table, place),
    dmrId: readBcd(record, idOffset) ?? 0,
    typeCode: table === TALK_GROUPS ? byteAt(record, 0) : GROUP,
  }
}

export const readEntries = (image: D878Image, kind: EntryKind): Entry[] =>
  usedPlaces(image, kind.table).map((place) => readEntry(image, kind, place))

/** Makes the two lists of the talk groups again, after one was added, removed, or has another ID. */
const listTalkGroups = (image: D878Image): D878Image => {
  const entries = readEntries(image, TALK_GROUP_KIND)
  const used = new Set(entries.map((e) => e.place))
  // The order of the radio is kept, and new ones go last.
  const listed: number[] = []
  const stored = bytesAt(image, ORDER, TALK_GROUPS.count * 4)
  for (let i = 0; i < TALK_GROUPS.count; i++) {
    const place = readNumber(stored, i * 4, 4)
    if (place === EMPTY) break
    listed.push(place)
  }
  const order = [...new Set([...listed.filter((place) => used.has(place)), ...used])]
  // The list fills whole blocks of 16 bytes, repeating its last item, and an empty block ends it: a radio
  // was seen to freeze with another end.
  while (order.length % 4 !== 0) {
    order.push(order.at(-1) ?? 0)
  }
  const orderBytes = new Uint8Array((TALK_GROUPS.count + 4) * 4).fill(0xff)
  order.forEach((place, i) => orderBytes.set(numberBytes(place, 4), i * 4))

  // The key is the BCD number moved by one bit, with the lowest one telling a group from a single radio.
  const keys = entries
    .map(({ place, dmrId, typeCode }) => ({ place, key: Number.parseInt(String(dmrId), 16) * 2 + (typeCode === GROUP ? 1 : 0) }))
    .sort((a, b) => a.key - b.key)
  const byId = new Uint8Array(TALK_GROUPS.count * 8).fill(0xff)
  keys.forEach(({ place, key }, i) => byId.set([...numberBytes(key, 4), ...numberBytes(place, 4)], i * 8))
  return patchImage(image, [[ORDER, orderBytes], [BY_ID, byId]])
}

/** Changes an entry in use. Fails, changing nothing, when it is not valid. */
export const writeEntry = (image: D878Image, kind: EntryKind, entry: Entry): Result<D878Image> => {
  const { table, idOffset } = kind
  const stored = readEntry(image, kind, entry.place)
  if (entry.dmrId !== stored.dmrId && !(Number.isInteger(entry.dmrId) && entry.dmrId >= 1 && entry.dmrId <= MAX_DMR_ID)) {
    return fail(message('error.range', { min: 1, max: MAX_DMR_ID }))
  }
  if (entry.typeCode !== stored.typeCode && CALL_TYPES[entry.typeCode] === undefined) {
    return fail('error.option')
  }
  const renamed = rename(image, table, entry.place, entry.name)
  if (!renamed.ok || (entry.dmrId === stored.dmrId && entry.typeCode === stored.typeCode)) {
    return renamed
  }
  const start = table.record(entry.place)
  if (table !== TALK_GROUPS) {
    return ok(patchImage(renamed.value, [[start + idOffset, bcdBytes(entry.dmrId)]]))
  }
  return ok(listTalkGroups(patchImage(renamed.value, [[start, [entry.typeCode]], [start + idOffset, bcdBytes(entry.dmrId)]])))
}

/** Adds an entry with ID 1, to be changed, in a place not in use. */
export const addEntry = (image: D878Image, { table, idOffset }: EntryKind, place: number, name: string): D878Image => {
  const next = patchImage(addAt(image, table, place, name), [[table.record(place) + idOffset, bcdBytes(1)]])
  return table === TALK_GROUPS ? listTalkGroups(next) : next
}

/** Removes an entry that nothing refers to (references.ts). */
export const removeEntry = (image: D878Image, { table }: EntryKind, place: number): D878Image => {
  const next = removeAt(image, table, place)
  return table === TALK_GROUPS ? listTalkGroups(next) : next
}

/** Takes out every talk group, and leaves a new one: digital channels need one to refer to. */
export const clearTalkGroups = (image: D878Image, name: string): D878Image => addEntry(removeAll(image, TALK_GROUPS), TALK_GROUP_KIND, 0, name)
