// Reading the GD-88's memory through its cable.
//
// 115200 baud, 8N1, DTR and RTS on. The computer asks for everything: it sends a 31-byte request,
// the radio answers with a text naming its model and with the number of pages it holds; then each
// "Read" gets one page of 2,048 bytes, without a frame, and one more "Read" after the last page gets
// "ChecksumR" and the 32-bit sum of every byte, big-endian. The number of pages depends on how many
// contacts, zones and channels are stored.
//
// It matches RT73-utils (M0DMP), which reads a radio of the same family, and was checked on a radio
// (firmware EOPSAB.021).
//
// Pure: the serial port is reached through a `Link`, so the protocol is tested with a simulated
// radio.

import { fail, ok, type Result } from '../../../codec/result'
import { LinkError, type Link } from '../../../serial/link'
import { isGd88, PAGE_SIZE } from '../codec/image'

export const BAUD_RATE = 115_200

export const ascii = (text: string): Uint8Array => new TextEncoder().encode(text)

/** "Flash Read ", then 20 bytes: the address (0x003C0000) and the most pages wanted (0xFF). */
export const READ_REQUEST = Uint8Array.of(...ascii('Flash Read '), 0x00, 0x3c, 0, 0, 0, 0, 0, 0xff, ...new Uint8Array(12))
export const PAGE_REQUEST = ascii('Read')
export const CHECKSUM_LABEL = 'ChecksumR'

/** The pages up to the contacts, and the ones of the zones and channels: their bytes in the answer. */
const PAGE_COUNT_BYTES = [18, 20] as const

const ANSWER_TIMEOUT_MS = 5_000
/** The answer has no length: it ends when the radio is silent for this long. */
const ANSWER_IDLE_MS = 500
const MAX_ANSWER = 512
export const PAGE_TIMEOUT_MS = 5_000

export const text = (bytes: Uint8Array): string => String.fromCharCode(...bytes)

/** The text the radio answers a request with, before the pages. */
export const readAnswer = async (link: Link): Promise<Uint8Array> => {
  const answer = [...(await link.read(1, ANSWER_TIMEOUT_MS))]
  try {
    while (answer.length < MAX_ANSWER) {
      answer.push(...(await link.read(1, ANSWER_IDLE_MS)))
    }
  } catch (e) {
    if (!(e instanceof LinkError && e.kind === 'timeout')) {
      throw e
    }
  }
  return Uint8Array.from(answer)
}

/** Reads the radio's whole memory, or says what went wrong, for the user to act on. */
export const receiveImage = async (link: Link, onProgress: (received: number, total: number) => void): Promise<Result<Uint8Array>> => {
  let answered = false
  let received = 0
  let total = 0
  try {
    await link.write(READ_REQUEST)
    const answer = await readAnswer(link)
    answered = true
    const pages = PAGE_COUNT_BYTES.reduce((sum, at) => sum + (answer[at] ?? 0), 0)
    if (pages === 0 || !isGd88(text(answer))) {
      return fail('radioddity/gd88:error.notRadio')
    }
    total = pages * PAGE_SIZE
    const image = new Uint8Array(total)
    onProgress(0, total)
    while (received < total) {
      await link.write(PAGE_REQUEST)
      image.set(await link.read(PAGE_SIZE, PAGE_TIMEOUT_MS), received)
      received += PAGE_SIZE
      onProgress(received, total)
    }
    await link.write(PAGE_REQUEST)
    const trailer = await link.read(CHECKSUM_LABEL.length + 4, PAGE_TIMEOUT_MS)
    const sum = image.reduce((a, b) => a + b, 0)
    if (text(trailer.subarray(0, CHECKSUM_LABEL.length)) !== CHECKSUM_LABEL || new DataView(trailer.buffer, trailer.byteOffset).getUint32(CHECKSUM_LABEL.length) !== sum) {
      return fail('radioddity/gd88:error.checksum')
    }
    return ok(image)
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
