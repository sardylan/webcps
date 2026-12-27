// The contacts of the GD-88: talk groups and other radios. Channels and RX groups refer to a contact by
// its number, from 1.

import { fail, message, ok, type Result } from '../../../codec/result'
import { MAX_DMR_ID } from '../../../codec/radioIds'
import { byteAt, CONTACT_LENGTH, contactCount, CONTACTS, numberBytes, patchImage, readNumber, type Gd88Image } from './image'
import { checkName, decodeName, encodeName, NAME_LENGTH } from './name'

/** The call types whose contacts can be made; others exist, kept as read. */
export const CONTACT_TYPES = { group: 4, private: 5, all: 6 } as const

export interface Contact {
  /** From 1, as channels refer to it. */
  id: number
  typeCode: number
  name: string
  dmrId: number
}

const offsetOf = (id: number): number => CONTACTS + (id - 1) * CONTACT_LENGTH

export const readContact = (image: Gd88Image, id: number): Contact => {
  const record = image.bytes.subarray(offsetOf(id), offsetOf(id) + CONTACT_LENGTH)
  return { id, typeCode: byteAt(record, 2), name: decodeName(record.subarray(3, 3 + NAME_LENGTH)), dmrId: readNumber(record, 13, 3) }
}

export const readContacts = (image: Gd88Image): Contact[] =>
  Array.from({ length: contactCount(image) }, (_, i) => readContact(image, i + 1))

const regionOf = (image: Gd88Image): Uint8Array => image.bytes.subarray(CONTACTS, CONTACTS + contactCount(image) * CONTACT_LENGTH)

/** Compares the contacts of two images with as many of them. */
export const contactsChanged = (a: Gd88Image, b: Gd88Image): boolean => {
  const other = regionOf(b)
  return regionOf(a).some((byte, i) => byte !== other[i])
}
export const restoreContacts = (image: Gd88Image, source: Gd88Image): Gd88Image => patchImage(image, CONTACTS, regionOf(source))

/** Changes an existing contact. Fails, changing nothing, when it is not valid. */
export const writeContact = (image: Gd88Image, contact: Contact): Result<Gd88Image> => {
  if (!(contact.id >= 1 && contact.id <= contactCount(image))) {
    throw new RangeError(`no contact ${contact.id}`)
  }
  const stored = readContact(image, contact.id)
  const wrong =
    checkName(contact.name, stored.name) ??
    (contact.typeCode !== stored.typeCode && !Object.values<number>(CONTACT_TYPES).includes(contact.typeCode)
      ? message('error.option')
      : contact.dmrId !== stored.dmrId && !(Number.isInteger(contact.dmrId) && contact.dmrId >= 1 && contact.dmrId <= MAX_DMR_ID)
        ? message('error.range', { min: 1, max: MAX_DMR_ID })
        : null)
  if (wrong) {
    return fail(wrong)
  }
  const offset = offsetOf(contact.id)
  const record = image.bytes.slice(offset, offset + CONTACT_LENGTH)
  record[2] = contact.typeCode
  if (contact.name !== stored.name) {
    record.set(encodeName(contact.name), 3)
  }
  record.set(numberBytes(contact.dmrId, 3), 13)
  return ok(patchImage(image, offset, record))
}
