// Moves, removes and puts back the items of every table, with everything that refers to them (references.ts).
//
// A moved item takes another place, so the image remembers where each one was when loaded (`origins`): comparing with
// the loaded image, or putting back a part of it, then refers to the items where they are now.

import { checkOrder } from '../../../codec/order'
import { isBlank, SECOND_PART } from './channel'
import { addEntry, listTalkGroups, RADIO_ID_KIND, TALK_GROUP_KIND } from './entries'
import { areasChanged, bytesAt, copyAreas, numberBytes, patchImage, readNumber, type Area, type D878Image, type Patch } from './image'
import { GROUP_KIND, HIDDEN_ZONES, readMembers, ROAMING_KIND, SCAN_KIND, SELECTED, writeMembers, ZONE_KIND } from './members'
import { listMessages, MESSAGE_AREAS, MESSAGE_COUNT, messageParts, MESSAGES_ID, usedMessages } from './messages'
import { NAME_LENGTH } from './name'
import { listsOf, referencesTo } from './references'
import { ROAMING_CHANNEL_AREAS } from './roaming'
import { APRS_FILTERS, ENCRYPTION_TABLES, FM_STATIONS, HOT_KEY_TABLES, ROAMING_TABLES, SIGNALLING_TABLES } from './rowTables'
import type { RowTable } from './rows'
import { addAt, bitsPatch, CHANNELS, isUsed, RADIO_IDS, recordOf, ROAMING_CHANNELS, TALK_GROUPS, usedPlaces, ZONES, type Bits, type Table } from './tables'

export interface ItemKind {
  id: string
  count: number
  /** Everything stored about these items. */
  areas: readonly Area[]
  used: (image: D878Image) => number[]
  /** Everything that is of the item in a place, apart from its bits; missing when the order is not free. */
  parts?: (place: number) => Area[]
  bits: readonly Bits[]
  /** Leaves the places as ones never used. */
  empty: (image: D878Image, places: readonly number[]) => D878Image
  /** What follows from which items there are, and in what order. */
  finish?: (image: D878Image) => D878Image
  /** Puts an item in the first place, for a radio that needs one. */
  first?: (image: D878Image, name: string) => D878Image
}

interface TableOptions extends Pick<ItemKind, 'finish' | 'first'> {
  areas: readonly Area[]
  /** What an item has besides its record and its name. */
  more?: (place: number) => Area[]
  bits?: readonly Bits[]
  /** Of `more`, in a place not in use. */
  fill?: number
}
const ofTable = (table: Table, { areas, more = () => [], bits = [], fill = 0xff, finish, first }: TableOptions): ItemKind => {
  const own = (place: number): Area[] => [[table.record(place), table.length], [table.name(place), table.nameLength ?? NAME_LENGTH]]
  const all = [table, ...bits]
  const filled = (parts: Area[], value: number): Patch[] => parts.map(([address, length]) => [address, new Uint8Array(length).fill(value)])
  return {
    id: table.id,
    count: table.count,
    areas,
    used: (image) => usedPlaces(image, table),
    parts: (place) => [...own(place), ...more(place)],
    bits: all,
    empty: (image, places) =>
      patchImage(image, [
        ...places.flatMap((place) => [...filled(own(place), 0xff), ...filled(more(place), fill)]),
        ...all.map((b) => bitsPatch(image, b, places.map((place) => [place, false]))),
      ]),
    finish,
    first,
  }
}

export const CHANNEL_ITEMS = ofTable(CHANNELS, {
  areas: [[CHANNELS.inUse, 500], ...Array.from({ length: 32 }, (_, bank) => bank * 128).flatMap((place): Area[] => {
    // The last bank has 32 channels, before the VFOs.
    const length = Math.min(128, CHANNELS.count - place) * CHANNELS.length
    return [[CHANNELS.record(place), length], [CHANNELS.record(place) + SECOND_PART, length]]
  })],
  more: (place) => [[CHANNELS.record(place) + SECOND_PART, CHANNELS.length]],
})
export const ZONE_ITEMS = ofTable(ZONES, {
  areas: ZONE_KIND.areas,
  more: (place) => SELECTED.map((start) => [start + place * 2, 2]),
  bits: [HIDDEN_ZONES],
  fill: 0,
  first: (image, name) => addAt(image, ZONES, 0, name),
})
export const SCAN_ITEMS = ofTable(SCAN_KIND.table, { areas: SCAN_KIND.areas })
export const GROUP_ITEMS = ofTable(GROUP_KIND.table, { areas: GROUP_KIND.areas })
export const TALK_GROUP_ITEMS = ofTable(TALK_GROUPS, {
  areas: TALK_GROUP_KIND.areas,
  finish: listTalkGroups,
  first: (image, name) => addEntry(image, TALK_GROUP_KIND, 0, name),
})
export const RADIO_ID_ITEMS = ofTable(RADIO_IDS, { areas: RADIO_ID_KIND.areas, first: (image, name) => addEntry(image, RADIO_ID_KIND, 0, name) })
export const ROAMING_CHANNEL_ITEMS = ofTable(ROAMING_CHANNELS, { areas: ROAMING_CHANNEL_AREAS })
export const ROAMING_ZONE_ITEMS = ofTable(ROAMING_KIND.table, { areas: ROAMING_KIND.areas })
export const MESSAGE_ITEMS: ItemKind = {
  id: MESSAGES_ID,
  count: MESSAGE_COUNT,
  areas: MESSAGE_AREAS,
  used: usedMessages,
  parts: messageParts,
  bits: [],
  empty: (image, places) => patchImage(image, places.flatMap(messageParts).map(([address, length]) => [address, new Uint8Array(length).fill(0xff)])),
  finish: listMessages,
}
const ofRows = (table: RowTable): ItemKind => ({
  id: table.id,
  count: table.count,
  areas: table.areas,
  used: table.used,
  parts: table.parts,
  bits: table.bits ?? [],
  empty: (image, places) => places.reduce((next, place) => table.remove?.(next, place) ?? next, image),
})

export const KINDS: ReadonlyMap<string, ItemKind> = new Map(
  [
    CHANNEL_ITEMS,
    ZONE_ITEMS,
    SCAN_ITEMS,
    GROUP_ITEMS,
    TALK_GROUP_ITEMS,
    RADIO_ID_ITEMS,
    ROAMING_CHANNEL_ITEMS,
    ROAMING_ZONE_ITEMS,
    MESSAGE_ITEMS,
    ...[...ENCRYPTION_TABLES, ...HOT_KEY_TABLES, ...ROAMING_TABLES, ...SIGNALLING_TABLES, APRS_FILTERS, FM_STATIONS].map(ofRows),
  ].map((kind) => [kind.id, kind]),
)
export const rowItems = (table: RowTable): ItemKind => KINDS.get(table.id) ?? ofRows(table)

/** Changes what refers to the items of a kind; `placeOf` tells the new place of an old one, or null for one gone. */
const renumber = (image: D878Image, { id, count }: ItemKind, placeOf: (place: number) => number | null, first: number): D878Image => {
  const patches = referencesTo(image, id, count).flatMap(({ address, size, place, bias, lost }): Patch[] => {
    const next = placeOf(place)
    return next === null ? lost(first) : next === place ? [] : [[address, numberBytes(next + bias, size)]]
  })
  let done = patchImage(image, patches)
  for (const list of listsOf(id)) {
    const empty = 256 ** list.size - 1
    // No item has this place.
    const gone = empty - 1
    for (const place of usedPlaces(done, list.table)) {
      const start = list.table.record(place) + list.offset
      const field = bytesAt(done, start, list.max * list.size)
      let lost = false
      const changes = Array.from({ length: list.max }, (_, i) => i).flatMap((i): Patch[] => {
        const member = readNumber(field, i * list.size, list.size)
        const next = member < count ? placeOf(member) : member
        lost ||= next === null
        return next === member ? [] : [[start + i * list.size, numberBytes(next ?? gone, list.size)]]
      })
      done = patchImage(done, changes)
      if (lost) {
        // The channel selected in a zone is told by its position, and is still the same one.
        done = writeMembers(done, list, place, readMembers(done, list, place).filter((member) => member !== gone))
      }
    }
  }
  return done
}

/** The place that the item now in each place had when loaded, or -1. */
const originsOf = (image: D878Image, { id, count }: ItemKind): readonly number[] => image.origins?.[id] ?? Array.from({ length: count }, (_, place) => place)
export const originOf = (image: D878Image, { id }: ItemKind, place: number): number => image.origins?.[id]?.[place] ?? place
const withOrigins = (image: D878Image, { id }: ItemKind, origins: readonly number[]): D878Image => ({ ...image, origins: { ...image.origins, [id]: origins } })

/** Puts in each of `places` the item that is in the same position of `from`: the same places in another order. */
export const orderItems = (image: D878Image, kind: ItemKind, places: readonly number[], from: readonly number[]): D878Image => {
  checkOrder(places, from)
  const { parts } = kind
  if (!parts) {
    throw new RangeError(`${kind.id} have no order`)
  }
  const oldOf = new Map(places.map((place, i) => [place, from[i] ?? place]))
  const moved = [...oldOf].filter(([place, old]) => place !== old)
  const newOf = new Map(moved.map(([place, old]) => [old, place]))
  const patches = moved.flatMap(([place, old]): Patch[] => {
    const targets = parts(place)
    return parts(old).map(([address, length], i) => [targets[i]?.[0] ?? address, bytesAt(image, address, length).slice()])
  })
  const bits = kind.bits.map((b) => bitsPatch(image, b, moved.map(([place, old]) => [place, isUsed(image, b, old)])))
  const next = renumber(patchImage(image, [...patches, ...bits]), kind, (place) => newOf.get(place) ?? place, 0)
  const origins = originsOf(image, kind)
  return withOrigins(kind.finish?.(next) ?? next, kind, origins.map((origin, place) => origins[oldOf.get(place) ?? place] ?? origin))
}

/** Takes items out, also of what refers to them. A radio that needs one is left with a new one, called `name`. */
export const removeItems = (image: D878Image, kind: ItemKind, places: readonly number[], name = ''): D878Image => {
  const gone = new Set(places)
  let next = kind.empty(image, places)
  if (kind.first && kind.used(next).length === 0) {
    next = kind.first(next, name)
  }
  next = renumber(next, kind, (place) => (gone.has(place) ? null : place), kind.used(next)[0] ?? 0)
  return withOrigins(kind.finish?.(next) ?? next, kind, originsOf(image, kind).map((origin, place) => (gone.has(place) ? -1 : origin)))
}

/** The loaded image, referring to the items of these kinds where they are now; the ones no longer there are left out. */
const renumberedFor = (loaded: D878Image, image: D878Image, kinds: Iterable<ItemKind>): D878Image => {
  let source = loaded
  for (const kind of kinds) {
    const now = new Map(originsOf(image, kind).map((origin, place) => [origin, place]))
    const used = new Set(kind.used(image))
    const wasUsed = new Set(kind.used(loaded))
    source = renumber(
      source,
      kind,
      (origin) => {
        const place = now.get(origin)
        return place === undefined || (wasUsed.has(origin) && !used.has(place)) ? null : place
      },
      kind.used(image)[0] ?? 0,
    )
  }
  return source
}

const sources = new WeakMap<D878Image, { loaded: D878Image; source: D878Image }>()
/** The loaded image to compare this one with: moving an item is no change of what refers to it. */
export const sourceOf = (loaded: D878Image, image: D878Image): D878Image => {
  if (!image.origins) {
    return loaded
  }
  const known = sources.get(image)
  if (known?.loaded === loaded) {
    return known.source
  }
  const { origins } = image
  const source = renumberedFor(loaded, image, [...KINDS.values()].filter((kind) => origins[kind.id]))
  sources.set(image, { loaded, source })
  return source
}

/** True when anything stored in these areas is not as it was loaded, order included. */
export const isPartChanged = (loaded: D878Image, image: D878Image, areas: readonly Area[]): boolean => areasChanged(sourceOf(loaded, image), image, areas)

/** Puts back everything of these kinds, or stored in `areas`, as it was loaded, and what refers to them. */
export const restoreItems = (image: D878Image, loaded: D878Image, kinds: readonly ItemKind[], areas = kinds.flatMap((kind) => [...kind.areas])): D878Image => {
  let next = image
  for (const kind of kinds) {
    const origins = originsOf(image, kind)
    const used = new Set(kind.used(image))
    const wasUsed = kind.used(loaded)
    next = renumber(
      next,
      kind,
      (place) => {
        const origin = origins[place] ?? -1
        // A new item goes away. What named a place already empty when loaded names it again.
        return origin === -1 || (used.has(place) && !wasUsed.includes(origin)) ? null : origin
      },
      wasUsed[0] ?? 0,
    )
  }
  const others = [...KINDS.values()].filter((kind) => !kinds.includes(kind))
  next = copyAreas(next, renumberedFor(loaded, image, others), areas)
  const left = Object.entries(image.origins ?? {}).filter(([id]) => !kinds.some((kind) => kind.id === id))
  return { ...next, origins: left.length === 0 ? undefined : Object.fromEntries(left) }
}

/** True for a channel that is not the loaded one of its place, or that differs from it. */
export const isChannelChanged = (loaded: D878Image, image: D878Image, place: number): boolean => {
  const used = isUsed(image, CHANNELS, place)
  if (used !== isUsed(loaded, CHANNELS, place)) {
    return true
  }
  if (isBlank(image, place)) {
    return !isBlank(loaded, place)
  }
  if (originOf(image, CHANNEL_ITEMS, place) !== place) {
    return true
  }
  const before = recordOf(sourceOf(loaded, image), CHANNELS, place)
  return used && recordOf(image, CHANNELS, place).some((byte, i) => byte !== before[i])
}

/** Puts back a channel as it was loaded, where it is now; a new one is what its place held, unless that one moved. */
export const restoreChannel = (image: D878Image, loaded: D878Image, place: number): D878Image => {
  const origins = originsOf(image, CHANNEL_ITEMS)
  const origin = originOf(image, CHANNEL_ITEMS, place)
  const from = origin !== -1 ? origin : origins.includes(place) ? -1 : place
  // Nothing refers to one that goes away.
  const next = from !== -1 && isUsed(loaded, CHANNELS, from) ? image : removeItems(image, CHANNEL_ITEMS, [place])
  if (from === -1) {
    return next
  }
  const source = renumberedFor(loaded, image, [...KINDS.values()].filter((kind) => kind !== CHANNEL_ITEMS))
  const done = patchImage(next, [
    [CHANNELS.record(place), recordOf(source, CHANNELS, from)],
    [CHANNELS.record(place) + SECOND_PART, bytesAt(source, CHANNELS.record(from) + SECOND_PART, CHANNELS.length)],
    bitsPatch(next, CHANNELS, [[place, isUsed(source, CHANNELS, from)]]),
  ])
  return withOrigins(done, CHANNEL_ITEMS, origins.map((origin, i) => (i === place ? from : origin)))
}
