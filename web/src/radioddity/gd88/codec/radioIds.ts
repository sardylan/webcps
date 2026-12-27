// The list of the radio IDs of the DMR users, which the radio looks up to show who is talking. The radio
// keeps it apart from its other memory, so it is not in the image: it is read and written on its own, and
// kept in a CSV file.
//
// In the radio the entries are in the order of the IDs, and of one of two kinds: a full one has 128 bytes,
// the ID (3 bytes, little-endian) and "callsign,name,city,state,country"; a simple one has 16, the ID and
// the callsign. Both are filled with zeros. Nothing tells the kind, seen from the commas, nor how many
// there are: the list ends where the IDs stop growing. A radio (firmware EOPSAB.021) left at least one blank page after
// each list written, also when the list filled its last page, so older entries never followed it directly.

import { MAX_DMR_ID, TEXT_FIELDS, type ListKind, type RadioId } from '../../../codec/radioIds'
import { numberBytes, readNumber } from './image'

/** The IDs the radio holds with the firmware of February 2025 or later, and with an older one. */
export const MAX_RADIO_IDS = 500_000
export const OLD_MAX_RADIO_IDS = 300_000

export const ENTRY_LENGTHS: Readonly<Record<ListKind, number>> = { full: 128, simple: 16 }
const ID_LENGTH = 3

const textOf = (bytes: Uint8Array): string => {
  const end = bytes.indexOf(0)
  return String.fromCharCode(...(end < 0 ? bytes : bytes.subarray(0, end)))
}

/** The kind of a list, by its first entry. */
const kindOf = (bytes: Uint8Array): ListKind => (textOf(bytes.subarray(ID_LENGTH, ENTRY_LENGTHS.full)).includes(',') ? 'full' : 'simple')

/** The list in the radio's memory, up to its end; what follows is not part of it. */
export const decodeRadioIds = (bytes: Uint8Array): { kind: ListKind; list: RadioId[] } => {
  const kind = kindOf(bytes)
  const length = ENTRY_LENGTHS[kind]
  const list: RadioId[] = []
  let last = 0
  for (let at = 0; at + length <= bytes.length; at += length) {
    const dmrId = readNumber(bytes, at, ID_LENGTH)
    if (dmrId <= last || dmrId === MAX_DMR_ID) {
      break
    }
    last = dmrId
    const [callsign = '', name = '', city = '', state = '', ...country] = textOf(bytes.subarray(at + ID_LENGTH, at + length)).split(',')
    list.push({ dmrId, callsign, name, city, state, country: country.join(',') })
  }
  return { kind, list }
}

/**
 * Follows a list while its pages arrive, to tell where it ends. The rest of its last page is blank, so an
 * ID out of order in the middle of a page is an error of the cable.
 */
export const followRadioIds = (): ((page: Uint8Array) => 'more' | 'end' | 'damaged') => {
  let length = 0
  let last = 0
  return (page) => {
    length ||= ENTRY_LENGTHS[kindOf(page)]
    for (let at = 0; at < page.length; at += length) {
      const entry = page.subarray(at, at + length)
      const dmrId = readNumber(entry, 0, ID_LENGTH)
      if (dmrId <= last || dmrId === MAX_DMR_ID) {
        return at === 0 || entry.every((byte) => byte === 0) || entry.every((byte) => byte === 0xff) ? 'end' : 'damaged'
      }
      last = dmrId
    }
    return 'more'
  }
}

/** ASCII only: accents are dropped, and so is what has no such letter. */
const plain = (text: string): string => text.normalize('NFD').replace(/[^ -~]/g, '')

/** The list as the radio keeps it, entries only. The commas separate the texts, so they become spaces. */
export const encodeRadioIds = (list: readonly RadioId[], kind: ListKind): Uint8Array => {
  const length = ENTRY_LENGTHS[kind]
  const bytes = new Uint8Array(list.length * length)
  list.forEach((entry, i) => {
    const texts = (kind === 'simple' ? (['callsign'] as const) : TEXT_FIELDS).map((field) =>
      field === 'country' ? plain(entry[field]) : plain(entry[field]).replaceAll(',', ' '),
    )
    bytes.set(numberBytes(entry.dmrId, ID_LENGTH), i * length)
    // A zero is left after a simple entry, where the next ID could look like text.
    const room = length - ID_LENGTH - (kind === 'simple' ? 1 : 0)
    bytes.set(new TextEncoder().encode(texts.join(',').slice(0, room)), i * length + ID_LENGTH)
  })
  return bytes
}
