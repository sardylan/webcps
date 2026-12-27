// Moves and removes the RX groups and scan lists of the GD-88. They keep the places in use, which may have free
// ones between them, and the channels refer to a list by its place, so the channels change too.

import { checkOrder } from '../../../codec/order'
import { LIST_COUNT } from './channel'
import { byteAt, CHANNEL_COUNT, patchImage, readNumber, RECORD_LENGTH, zoneCount, zonesOffset, type Gd88Image } from './image'
import { listOffset, readListNames, regionOf, type ListKind } from './lists'

/** Changes the lists that the channels refer to; 0 is none. */
export const renumberLists = (image: Gd88Image, kind: ListKind, places: ReadonlyMap<number, number>): Gd88Image => {
  const bytes = image.bytes.slice()
  const first = zonesOffset(image) + zoneCount(image) * RECORD_LENGTH + kind.inChannel
  for (let i = 0; i < readNumber(bytes, CHANNEL_COUNT, 2); i++) {
    const at = first + i * RECORD_LENGTH
    bytes[at] = places.get(byteAt(bytes, at)) ?? byteAt(bytes, at)
  }
  return { ...image, bytes }
}

/** The place a list was loaded from; 0 once that one was removed. */
const listOrigin = (image: Gd88Image, kind: ListKind, place: number): number => image[kind.origins]?.[place - 1] ?? place

const originsOf = (image: Gd88Image, kind: ListKind): number[] => Array.from({ length: LIST_COUNT }, (_, i) => listOrigin(image, kind, i + 1))

/** Where the loaded lists are now, by the place they were loaded from; 0 for one that was removed. */
export const listPlaces = (image: Gd88Image, kind: ListKind): Map<number, number> => {
  const places = new Map(Array.from({ length: LIST_COUNT }, (_, i) => [i + 1, 0]))
  originsOf(image, kind).forEach((origin, i) => origin !== 0 && places.set(origin, i + 1))
  return places
}

/** Puts in each of `places` the list that is in the same place of `from`: the same places, in another order. */
export const orderLists = (image: Gd88Image, kind: ListKind, places: readonly number[], from: readonly number[]): Gd88Image => {
  checkOrder(places, from)
  const origins = originsOf(image, kind)
  const next = renumberLists(image, kind, new Map(from.map((old, i) => [old, places[i] ?? old])))
  places.forEach((place, i) => {
    const old = from[i] ?? place
    const offset = listOffset(kind, old)
    next.bytes.set(image.bytes.subarray(offset, offset + kind.length), listOffset(kind, place))
    origins[place - 1] = listOrigin(image, kind, old)
  })
  return { ...next, [kind.origins]: origins }
}

/** Removes lists, also from the channels that have them. */
export const removeLists = (image: Gd88Image, kind: ListKind, places: readonly number[]): Gd88Image => {
  const next = renumberLists(image, kind, new Map(places.map((place) => [place, 0])))
  const origins = originsOf(image, kind)
  places.forEach((place) => {
    next.bytes.fill(0, listOffset(kind, place), listOffset(kind, place) + kind.length)
    origins[place - 1] = 0
  })
  return { ...next, [kind.origins]: origins }
}

/** Puts back every list as in `source`, where it was. A channel does not get back a list that was removed. */
export const restoreLists = (image: Gd88Image, source: Gd88Image, kind: ListKind): Gd88Image => {
  const loaded = readListNames(source, kind)
  // A list made since then is not there any more.
  const places = new Map([...readListNames(image, kind).keys()].map((place) => [place, loaded.has(listOrigin(image, kind, place)) ? listOrigin(image, kind, place) : 0]))
  return { ...patchImage(renumberLists(image, kind, places), kind.offset, regionOf(source, kind)), [kind.origins]: undefined }
}
