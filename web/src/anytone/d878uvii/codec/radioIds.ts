// The list of the radio IDs of the DMR users, kept apart from the rest: its size at LIST_SIZE, and the entries in
// banks of 100,000 bytes from LIST_START. An entry may go on in the next bank. It has 6 bytes (call type, ID in BCD,
// flags) and six texts, each ended by a zero: name, city, callsign, state, country, comment. The flags are left out, and
// so is the comment, which the CSV file has no column for. Checked on a radio with 268,866 entries.

import type { ListKind, RadioId } from '../../../codec/radioIds'
import { readBcd, readNumber } from './image'

export const MAX_RADIO_IDS = 500_000
export const LIST_SIZE = 0x4840000
const LIST_START = 0x5500000
const BANK_STEP = 0x40000
export const BANK_LENGTH = 100_000
export const bankStart = (bank: number): number => LIST_START + bank * BANK_STEP

/** The bytes of the entries, from the address after the last one that the radio tells beside the count. */
export const readLength = (size: Uint8Array): number => {
  const span = readNumber(size, 4, 4) - LIST_START
  return Math.floor(span / BANK_STEP) * BANK_LENGTH + (span % BANK_STEP)
}

/** The countries with the most users: enough to tell which column holds the countries. */
const COUNTRIES = new Set(['United States', 'United Kingdom', 'Germany', 'Italy', 'China', 'Canada', 'Spain', 'France', 'Brazil', 'Australia', 'Japan'])

const HEAD_LENGTH = 6
const TEXTS = 6
/** The longest texts, with their zeros. */
export const MAX_ENTRY_LENGTH = HEAD_LENGTH + 17 + 16 + 9 + 17 + 17 + 17

/** How many entries there are; an erased memory has none. */
export const readCount = (size: Uint8Array): number => {
  const count = readNumber(size, 0, 4)
  return count === 0xffffffff ? 0 : count
}

/** Follows entries while they arrive: tells how many bytes of the block belong to the first `count` ones. */
export const followEntries = (count: number): ((block: Uint8Array) => { used: number; ended: boolean }) => {
  let left = count
  let head = HEAD_LENGTH
  let texts = TEXTS
  return (block) => {
    for (let i = 0; i < block.length; i++) {
      if (left === 0) {
        return { used: i, ended: true }
      }
      if (head > 0) {
        head--
      } else if (block[i] === 0 && --texts === 0) {
        left--
        head = HEAD_LENGTH
        texts = TEXTS
      }
    }
    return { used: block.length, ended: left === 0 }
  }
}

/** The entries, up to one that is not whole or has no ID. */
export const decodeRadioIds = (bytes: Uint8Array): { kind: ListKind; list: RadioId[] } => {
  const list: RadioId[] = []
  const decoder = new TextDecoder('windows-1252')
  /** The texts of the entries whose list has first and last name apart, which moves the other columns by one. */
  const moved: RadioId[] = []
  let [asNamed, byOne] = [0, 0]
  let at = 0
  while (at + HEAD_LENGTH < bytes.length) {
    const dmrId = readBcd(bytes, at + 1)
    if (!dmrId) {
      break
    }
    at += HEAD_LENGTH
    const texts: string[] = []
    while (texts.length < TEXTS) {
      const end = bytes.indexOf(0, at)
      if (end < 0) {
        break
      }
      texts.push(decoder.decode(bytes.subarray(at, end)))
      at = end + 1
    }
    if (texts.length < TEXTS) {
      break
    }
    const [name = '', city = '', callsign = '', state = '', country = '', comment = ''] = texts
    list.push({ dmrId, callsign, name, city, state, country })
    moved.push({ dmrId, callsign, name: `${name} ${city}`.trim(), city: state, state: country, country: comment })
    if (COUNTRIES.has(country)) asNamed++
    if (COUNTRIES.has(comment)) byOne++
  }
  return { kind: 'full', list: (byOne > asNamed ? moved : list).sort((a, b) => a.dmrId - b.dmrId) }
}
