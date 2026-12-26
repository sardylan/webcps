// Reading and writing the GD-88's list of radio IDs through its cable, with the same requests as the rest
// of the memory (clone.ts) at another address.
//
// Read: the pages asked for are all sent, whatever they hold, so the whole space of the list is read; its
// end is found in what arrived (codec/radioIds.ts). The request was checked on a radio (firmware EOPSAB.021).
//
// Write: the request also tells the length of an entry and how many there are. The radio answers each
// page with "Write", and the last one with "Checksum", a letter and the sum of every byte. RT73-utils
// (M0DMP) writes this list the same way; it was not tried on a radio from here.
//
// Pure: the serial port is reached through a `Link`, so the protocol is tested with a simulated radio.

import { fail, ok, type Result } from '../../../codec/result'
import { LinkError, type Link } from '../../../serial/link'
import { isGd88, PAGE_SIZE } from '../codec/image'
import { ENTRY_LENGTH, MAX_RADIO_IDS } from '../codec/radioIds'
import { ascii, CHECKSUM_LABEL, PAGE_REQUEST, PAGE_TIMEOUT_MS, readAnswer, text } from './clone'

const ADDRESS = [0x81, 0x10, 0, 0, 0, 0] as const
const PAGES = (MAX_RADIO_IDS * ENTRY_LENGTH) / PAGE_SIZE
export const LIST_SPACE = PAGES * PAGE_SIZE

const big = (value: number, length: number): number[] => Array.from({ length }, (_, i) => (value >>> (8 * (length - 1 - i))) & 0xff)
const sumOf = (page: Uint8Array): number => page.reduce((a, b) => a + b, 0)
const uint32 = (bytes: Uint8Array, at: number): number => new DataView(bytes.buffer, bytes.byteOffset).getUint32(at)

export const READ_IDS_REQUEST = Uint8Array.of(...ascii('Flash Read '), ...ADDRESS, ...big(PAGES, 2), ...new Uint8Array(12))
export const writeIdsRequest = (pages: number, count: number): Uint8Array =>
  Uint8Array.of(...ascii('Flash Write'), ...ADDRESS, ...big(pages, 2), ...new Uint8Array(12), 0x2b, ENTRY_LENGTH, 0x2b, 0, ...big(count, 3))

/** Reads the whole space of the list. */
export const receiveRadioIds = async (link: Link, onProgress: (received: number, total: number) => void): Promise<Result<Uint8Array>> => {
  let answered = false
  let received = 0
  try {
    await link.write(READ_IDS_REQUEST)
    const answer = text(await readAnswer(link))
    answered = true
    if (!answer.includes('Read') || !isGd88(answer)) {
      return fail('radioddity/gd88:error.notRadio')
    }
    const bytes = new Uint8Array(LIST_SPACE)
    let sum = 0
    while (received < LIST_SPACE) {
      await link.write(PAGE_REQUEST)
      const page = await link.read(PAGE_SIZE, PAGE_TIMEOUT_MS)
      bytes.set(page, received)
      sum += sumOf(page)
      received += PAGE_SIZE
      onProgress(received, LIST_SPACE)
    }
    await link.write(PAGE_REQUEST)
    const trailer = await link.read(CHECKSUM_LABEL.length + 4, PAGE_TIMEOUT_MS)
    // The radio's sum has 32 bits.
    return text(trailer.subarray(0, CHECKSUM_LABEL.length)) === CHECKSUM_LABEL && uint32(trailer, CHECKSUM_LABEL.length) === sum >>> 0
      ? ok(bytes)
      : fail('radioddity/gd88:error.checksum')
  } catch (e) {
    if (e instanceof LinkError) {
      return e.kind === 'closed'
        ? fail('error.closed')
        : answered
          ? fail('radioddity/gd88:error.stopped', { received, total: LIST_SPACE })
          : fail('radioddity/gd88:error.noAnswer')
    }
    return fail('error.other', { message: e instanceof Error ? e.message : String(e) })
  }
}

/** Writes the encoded entries in place of the radio's list. */
export const sendRadioIds = async (
  link: Link,
  entries: Uint8Array,
  count: number,
  onProgress: (sent: number, total: number) => void,
): Promise<Result<void>> => {
  if (count < 1 || count > MAX_RADIO_IDS || entries.length !== count * ENTRY_LENGTH) {
    throw new RangeError(`${count} radio IDs in ${entries.length} bytes`)
  }
  const pages = Math.ceil(entries.length / PAGE_SIZE)
  const total = pages * PAGE_SIZE
  let answered = false
  let sent = 0
  try {
    await link.write(writeIdsRequest(pages, count))
    const answer = text(await readAnswer(link))
    answered = true
    if (!isGd88(answer)) {
      return fail('radioddity/gd88:error.notRadio')
    }
    if (!answer.includes('Write')) {
      return fail('radioddity/gd88:error.notAccepted')
    }
    let sum = 0
    while (sent < total) {
      const page = new Uint8Array(PAGE_SIZE)
      page.set(entries.subarray(sent, sent + PAGE_SIZE))
      sum += sumOf(page)
      await link.write(page)
      const last = sent + PAGE_SIZE === total
      if (text(await link.read(5, PAGE_TIMEOUT_MS)) !== (last ? 'Check' : 'Write')) {
        return fail('radioddity/gd88:error.writeRefused', { sent, total })
      }
      if (last && uint32(await link.read(CHECKSUM_LABEL.length - 1, PAGE_TIMEOUT_MS), 4) !== sum >>> 0) {
        return fail('radioddity/gd88:error.writeChecksum')
      }
      sent += PAGE_SIZE
      onProgress(sent, total)
    }
    return ok(undefined)
  } catch (e) {
    if (e instanceof LinkError) {
      return e.kind === 'closed'
        ? fail('error.closedWriting')
        : answered
          ? fail('radioddity/gd88:error.writeRefused', { sent, total })
          : fail('radioddity/gd88:error.noAnswer')
    }
    return fail('error.other', { message: e instanceof Error ? e.message : String(e) })
  }
}
