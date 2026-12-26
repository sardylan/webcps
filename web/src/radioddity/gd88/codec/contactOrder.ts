// Moves the contacts of the GD-88. They are numbered from 1 by their place, so what refers to them by
// number changes too: the channels and the RX groups. Nothing else in the image is known to.

import { LIST_COUNT } from './channel'
import { restoreContacts } from './contact'
import { byteAt, CHANNEL_COUNT, CONTACT_LENGTH, contactCount, CONTACTS, numberBytes, readNumber, RECORD_LENGTH, zoneCount, zonesOffset, type Gd88Image } from './image'
import { RX_GROUPS } from './lists'

/** Changes the contacts that channels and RX groups refer to. A number of no contact stays as it is. */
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
  for (let place = 0; place < LIST_COUNT; place++) {
    const group = RX_GROUPS.offset + place * RX_GROUPS.length
    if (byteAt(bytes, group) !== 0) {
      for (let i = 0; i < RX_GROUPS.max; i++) {
        const offset = group + RX_GROUPS.members + i * RX_GROUPS.memberLength
        const number = numbers.get(readNumber(bytes, offset, RX_GROUPS.memberLength))
        if (number !== undefined) {
          bytes.set(numberBytes(number, RX_GROUPS.memberLength), offset)
        }
      }
    }
  }
  return { ...image, bytes }
}

/** Puts the contacts in another order, given as the numbers they have now. */
export const orderContacts = (image: Gd88Image, order: readonly number[]): Gd88Image => {
  const numbers = new Map(order.map((id, i) => [id, i + 1]))
  const count = contactCount(image)
  if (order.length !== count || numbers.size !== count || order.some((id) => !(id >= 1 && id <= count))) {
    throw new RangeError('not every contact once')
  }
  const next = renumberContacts(image, numbers)
  order.forEach((id, i) => {
    const from = CONTACTS + (id - 1) * CONTACT_LENGTH
    // The first two bytes are its number, which follows its place.
    next.bytes.set(image.bytes.subarray(from + 2, from + CONTACT_LENGTH), CONTACTS + i * CONTACT_LENGTH + 2)
  })
  return { ...next, contactOrigins: order.map((id) => image.contactOrigins?.[id - 1] ?? id) }
}

/** Puts back every contact as loaded, where it was. */
export const restoreAllContacts = (image: Gd88Image, loaded: Gd88Image): Gd88Image => {
  const origins = image.contactOrigins
  const inPlace = origins ? orderContacts(image, origins.map((_, i) => origins.indexOf(i + 1) + 1)) : image
  return restoreContacts(inPlace, loaded)
}
