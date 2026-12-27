// Reading and writing a part of the GD-88's memory, with the same requests (clone.ts) at the address of that
// part. The image is only written from here: clone.ts reads it, because the radio tells how long it is.
//
// Read: the pages asked for are all sent, whatever they hold. It was checked on a radio (firmware
// EOPSAB.021). A radio stopped in the middle does not answer the next request, which ends that transfer.
//
// Write: the radio answers each page with "Write", and the end with "Checksum", a letter and the sum of
// every byte. RT73-utils (M0DMP) writes the same way. It was checked on a radio with the image and the startup
// image, not with the list of radio IDs. After the image the radio restarts, and for some seconds its answers are wrong.
//
// In update mode another program of the radio answers, the loader. It reads the same way, but does not name the
// model, and its request to write is shorter.
//
// Pure: the serial port is reached through a `Link`, so the protocol is tested with a simulated radio.

import { fail, ok, type Result } from '../../../codec/result'
import { LinkError, type Link } from '../../../serial/link'
import { isGd88, PAGE_SIZE } from '../codec/image'
import { ascii, CHECKSUM_LABEL, PAGE_REQUEST, PAGE_TIMEOUT_MS, readAnswer, text } from './clone'

/** The numbers in the requests are big-endian. */
export const big = (value: number, length: number): number[] => Array.from({ length }, (_, i) => (value >>> (8 * (length - 1 - i))) & 0xff)
const sumOf = (page: Uint8Array): number => page.reduce((a, b) => a + b, 0)
const uint32 = (bytes: Uint8Array, at: number): number => new DataView(bytes.buffer, bytes.byteOffset).getUint32(at)

/** The loader of a GD-88, "Write_2M_V1.08BZSR" on the radio checked; others of the family may have the same. */
export const isLoader = (answer: string): boolean => /_2M_V[\d.]+BZSR/.test(answer)

const NO_MORE = new Uint8Array(12)
const request = (command: string, address: number, pages: number, end: Iterable<number> = NO_MORE): Uint8Array =>
  Uint8Array.of(...ascii(command), ...big(address, 4), 0, 0, ...big(pages, 2), ...end)

/**
 * Ends a transfer left half way. The radio takes the next request as the end of it, and answers only the one
 * after: this one is there to be lost. Should the radio answer, the page is read to the end.
 */
const endTransfer = async (link: Link, address: number): Promise<void> => {
  try {
    await link.write(request('Flash Read ', address, 1))
    await readAnswer(link)
    await link.write(PAGE_REQUEST)
    await link.read(PAGE_SIZE, PAGE_TIMEOUT_MS)
    await link.write(PAGE_REQUEST)
    await link.read(CHECKSUM_LABEL.length + 4, PAGE_TIMEOUT_MS)
  } catch (e) {
    if (!(e instanceof LinkError)) {
      throw e
    }
  }
}

/**
 * Reads some pages. `follow` sees each one and tells when the rest is not needed: the transfer then stops
 * there, without the radio's checksum, which comes after the last page.
 */
export const receiveArea = async (
  link: Link,
  address: number,
  pages: number,
  onProgress: (received: number, total: number) => void,
  follow?: (page: Uint8Array) => 'more' | 'end' | 'damaged',
  isRadio: (answer: string) => boolean = isGd88,
): Promise<Result<Uint8Array>> => {
  const total = pages * PAGE_SIZE
  let answered = false
  let received = 0
  try {
    await link.write(request('Flash Read ', address, pages))
    const answer = text(await readAnswer(link))
    answered = true
    if (!answer.includes('Read') || !isRadio(answer)) {
      return fail('radioddity/gd88:error.notRadio')
    }
    const bytes = new Uint8Array(total)
    let sum = 0
    while (received < total) {
      await link.write(PAGE_REQUEST)
      const page = await link.read(PAGE_SIZE, PAGE_TIMEOUT_MS)
      bytes.set(page, received)
      sum += sumOf(page)
      received += PAGE_SIZE
      onProgress(received, total)
      const state = follow?.(page)
      if (state === 'end' || state === 'damaged') {
        if (received < total) {
          await endTransfer(link, address)
        }
        return state === 'end' ? ok(bytes.slice(0, received)) : fail('radioddity/gd88:error.damagedList')
      }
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
          ? fail('radioddity/gd88:error.stopped', { received, total })
          : fail('radioddity/gd88:error.noAnswer')
    }
    return fail('error.other', { message: e instanceof Error ? e.message : String(e) })
  }
}

/**
 * Writes bytes, filling the last page with zeros. `more` ends the request of the parts that tell more than their
 * pages; it is null for the loader.
 */
export const sendArea = async (
  link: Link,
  address: number,
  bytes: Uint8Array,
  more: readonly number[] | null,
  onProgress: (sent: number, total: number) => void,
): Promise<Result<void>> => {
  if (bytes.length === 0) {
    throw new RangeError('nothing to write')
  }
  const pages = Math.ceil(bytes.length / PAGE_SIZE)
  const total = pages * PAGE_SIZE
  let answered = false
  let sent = 0
  try {
    await link.write(request('Flash Write', address, pages, more ? [...NO_MORE, ...more] : []))
    const answer = text(await readAnswer(link))
    answered = true
    if (!(more ? isGd88 : isLoader)(answer)) {
      return fail('radioddity/gd88:error.notRadio')
    }
    if (!answer.includes('Write')) {
      return fail('radioddity/gd88:error.notAccepted')
    }
    let sum = 0
    while (sent < total) {
      const page = new Uint8Array(PAGE_SIZE)
      page.set(bytes.subarray(sent, sent + PAGE_SIZE))
      sum += sumOf(page)
      await link.write(page)
      const last = sent + PAGE_SIZE === total
      let reply = text(await link.read(5, PAGE_TIMEOUT_MS))
      if (last && reply === 'Write') {
        // Some parts answer the last page as the others, then the end.
        reply = text(await link.read(5, PAGE_TIMEOUT_MS))
      }
      if (reply !== (last ? 'Check' : 'Write')) {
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
