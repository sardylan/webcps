// Adds, removes and moves the contacts of the GD-88. They are numbered from 1 by their place, so what refers to
// them by number changes too: the channels and the RX groups. Nothing else in the image is known to. The zones and
// channels follow the contacts, and move when these need another page.

import { LIST_COUNT } from './channel'
import { CONTACT_TYPES, readContacts, regionOf } from './contact'
import { byteAt, CHANNEL_COUNT, CONTACT_COUNT, CONTACT_LENGTH, contactCount, CONTACTS, numberBytes, PAGE_SIZE, readNumber, RECORD_LENGTH, zoneCount, zonesOffset, zonesOffsetAfter, type Gd88Image } from './image'
import { RX_GROUPS } from './lists'
import { encodeName, freeName } from './name'

/** What the radio holds. */
export const MAX_CONTACTS = 2_000

/**
 * Changes the contacts that channels and RX groups refer to; one whose new number is 0 was removed: channels then
 * have none, and groups are shorter. A number of no contact stays as it is.
 */
export const renumberContacts = (image: Gd88Image, numbers: ReadonlyMap<number, number>): Gd88Image => {
  const bytes = image.bytes.slice()
  const first = zonesOffset(image) + zoneCount(image) * RECORD_LENGTH
  for (let i = 0; i < readNumber(bytes, CHANNEL_COUNT, 2); i++) {
    const offset = first + i * RECORD_LENGTH + 0x1e
    // 12 bits; the other 4 are something else.
    const value = readNumber(bytes, offset, 2)
    const number = numbers.get(value & 0xfff)
    if (number !== undefined) {
      bytes.set(numberBytes((value & 0xf000) | number, 2), offset)
    }
  }
  const { offset, length, members, memberLength, max } = RX_GROUPS
  for (let place = 0; place < LIST_COUNT; place++) {
    const group = offset + place * length
    if (byteAt(bytes, group) !== 0) {
      const old = Array.from({ length: max }, (_, i) => readNumber(bytes, group + members + i * memberLength, memberLength))
      const next = old.map((member) => numbers.get(member) ?? member)
      // The others move up only when one goes.
      const kept = next.some((member, i) => member === 0 && old[i] !== 0) ? next.filter((member) => member !== 0) : next
      for (let i = 0; i < max; i++) {
        bytes.set(numberBytes(kept[i] ?? 0, memberLength), group + members + i * memberLength)
      }
    }
  }
  return { ...image, bytes }
}

/** Puts other contacts in place of the ones of the image, and the zones and channels after them. */
const withContacts = (image: Gd88Image, records: Uint8Array): Gd88Image => {
  const count = records.length / CONTACT_LENGTH
  const [oldStart, start] = [zonesOffset(image), zonesOffsetAfter(count)]
  const zones = image.bytes.subarray(oldStart, oldStart + (zoneCount(image) + readNumber(image.bytes, CHANNEL_COUNT, 2)) * RECORD_LENGTH)
  let bytes: Uint8Array
  if (start === oldStart) {
    bytes = image.bytes.slice()
    bytes.fill(0, CONTACTS, CONTACTS + Math.max(count, contactCount(image)) * CONTACT_LENGTH)
  } else {
    bytes = new Uint8Array(Math.ceil((start + zones.length) / PAGE_SIZE) * PAGE_SIZE)
    bytes.set(image.bytes.subarray(0, CONTACTS))
    bytes.set(zones, start)
  }
  bytes.set(numberBytes(count, 2), CONTACT_COUNT)
  bytes.set(records, CONTACTS)
  return { ...image, bytes }
}

/** The number each contact, now with the numbers from 1 to `count`, has in the new order; 0 when it is not there. */
const newNumbers = (count: number, order: readonly (number | null)[]): Map<number, number> => {
  const numbers = new Map(Array.from({ length: count }, (_, i) => [i + 1, 0]))
  order.forEach((id, i) => id !== null && numbers.set(id, i + 1))
  return numbers
}

/** Leaves only the contacts of `order`, given as the numbers they have now, in that order; null is a new one. */
export const arrangeContacts = (image: Gd88Image, order: readonly (number | null)[]): Gd88Image => {
  const count = contactCount(image)
  const kept = order.filter((id) => id !== null)
  if (order.length < 1 || order.length > MAX_CONTACTS || new Set(kept).size !== kept.length || kept.some((id) => !(id >= 1 && id <= count))) {
    throw new RangeError('not contacts of the radio, once each')
  }
  const name = freeName('TG', readContacts(image).map((contact) => contact.name))
  const records = new Uint8Array(order.length * CONTACT_LENGTH)
  order.forEach((id, i) => {
    const from = CONTACTS + ((id ?? 1) - 1) * CONTACT_LENGTH
    records.set(id === null ? [0, 0, CONTACT_TYPES.group, ...encodeName(name), 1, 0, 0] : image.bytes.subarray(from, from + CONTACT_LENGTH), i * CONTACT_LENGTH)
    records.set(numberBytes(i + 1, 2), i * CONTACT_LENGTH)
  })
  return {
    ...withContacts(renumberContacts(image, newNumbers(count, order)), records),
    contactOrigins: order.map((id) => (id === null || !image.contactOrigins ? id : (image.contactOrigins[id - 1] ?? null))),
  }
}

/** Where the loaded contacts are now, by the number they were loaded with. */
export const contactNumbers = (loaded: Gd88Image, origins: readonly (number | null)[]): Map<number, number> => newNumbers(contactCount(loaded), origins)

/** Puts back every contact as loaded, where it was. What lost a contact that was removed does not get it back. */
export const restoreAllContacts = (image: Gd88Image, loaded: Gd88Image): Gd88Image => {
  const numbers = new Map(image.contactOrigins?.map((origin, i) => [i + 1, origin ?? 0]))
  return { ...withContacts(renumberContacts(image, numbers), regionOf(loaded)), contactOrigins: undefined }
}
