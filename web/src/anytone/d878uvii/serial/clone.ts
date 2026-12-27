// Reading the AT-D878UVII Plus's memory through its cable.
//
// The radio has its own USB port and ignores the speed. "PROGRAM" opens the session ("QX" and 0x06), 0x02 asks
// for the identification (16 bytes), "R" with an address and a length asks for up to 255 bytes, and "END" closes
// the session: the radio then restarts, also when it was only read. An answer is "W", the address, the length,
// the data, the 8-bit sum of everything after the "W", and 0x06.
//
// Checked on a radio (identification V101). Pure: the serial port is reached through a `Link`, so the protocol is
// tested with a simulated radio.

import { fail, ok, type Result } from '../../../codec/result'
import { checksum, LinkError, pause, type Link } from '../../../serial/link'
import { FILE_LENGTH, HEADER_LENGTH, IDENTITY_LENGTH, MAGIC, MODEL, offsetOf, text, type Area } from '../codec/image'
import { areasInUse, FIRST_AREAS } from '../codec/used'

export const BAUD_RATE = 115_200

const ascii = (value: string): Uint8Array => new TextEncoder().encode(value)
export const OPEN_REQUEST = ascii('PROGRAM')
export const OPEN_ANSWER = 'QX\x06'
export const IDENTITY_REQUEST = Uint8Array.of(0x02)
export const CLOSE_REQUEST = ascii('END')
const READ = 0x52
const DATA = 0x57
const DONE = 0x06

export const BLOCK_LENGTH = 240
const HEAD_LENGTH = 6
const TIMEOUT_MS = 2_000
/** The radio may be erasing before it answers a "W", and is storing everything when it answers the "END" after them. */
const STORE_TIMEOUT_MS = 10_000
const TRIES = 3
/** Between two tries, so that the rest of a damaged answer has arrived. */
const RETRY_PAUSE_MS = 200

export const readRequest = (address: number, length: number): Uint8Array => {
  const request = new Uint8Array(HEAD_LENGTH)
  request[0] = READ
  new DataView(request.buffer).setUint32(1, address)
  request[5] = length
  return request
}

/** Drops what has arrived and nobody read. */
const drain = async (link: Link): Promise<void> => {
  try {
    for (;;) {
      await link.read(1, 1)
    }
  } catch (e) {
    if (!(e instanceof LinkError && e.kind === 'timeout')) {
      throw e
    }
  }
}

/** One block, or null when it arrived damaged each time. */
const readBlock = async (link: Link, address: number, length: number): Promise<Uint8Array | null> => {
  const request = readRequest(address, length)
  for (let attempt = 0; attempt < TRIES; attempt++) {
    if (attempt > 0) {
      await pause(RETRY_PAUSE_MS)
      await drain(link)
    }
    await link.write(request)
    const answer = await link.read(HEAD_LENGTH + length + 2, TIMEOUT_MS)
    const end = HEAD_LENGTH + length
    const sameHead = answer[0] === DATA && request.every((byte, i) => i === 0 || byte === answer[i])
    if (sameHead && answer[end] === checksum(answer.subarray(1, end)) && answer[end + 1] === DONE) {
      return answer.subarray(HEAD_LENGTH, end)
    }
  }
  return null
}

/** Reads one area after the other, telling `onBlock` where each block goes. False when one stays damaged. */
export type ReadArea = (address: number, length: number, onBlock: (block: Uint8Array, address: number) => void) => Promise<boolean>

/** Sends one "W", and tells whether the radio acknowledged it (write.ts). */
export type WriteBlock = (request: Uint8Array) => Promise<boolean>

/**
 * Runs a transfer in a session of its own, or says what went wrong, for the user to act on. The session is always
 * closed, but for one with a writing that did not end: closing it would make the radio keep an incomplete memory.
 * `progress` is what the transfer keeps up to date, for the message of a radio that stops.
 */
export const inSession = async <T>(
  link: Link,
  progress: { received: number; total: number },
  transfer: (read: ReadArea, identity: Uint8Array, write: WriteBlock) => Promise<Result<T>>,
): Promise<Result<T>> => {
  let open = false
  let written = false
  const close = async (timeoutMs: number): Promise<boolean> => {
    open = false
    await link.write(CLOSE_REQUEST)
    return (await link.read(1, timeoutMs))[0] === DONE
  }
  const write: WriteBlock = async (request) => {
    written = true
    await link.write(request)
    return (await link.read(1, STORE_TIMEOUT_MS))[0] === DONE
  }
  const read: ReadArea = async (address, length, onBlock) => {
    for (let offset = 0; offset < length; offset += BLOCK_LENGTH) {
      const block = await readBlock(link, address + offset, Math.min(BLOCK_LENGTH, length - offset))
      if (!block) {
        return false
      }
      onBlock(block, address + offset)
    }
    return true
  }
  try {
    await link.write(OPEN_REQUEST)
    if (text(await link.read(OPEN_ANSWER.length, TIMEOUT_MS)) !== OPEN_ANSWER) {
      return fail('anytone/d878uvii:error.notRadio')
    }
    open = true
    await link.write(IDENTITY_REQUEST)
    const identity = await link.read(IDENTITY_LENGTH, TIMEOUT_MS)
    if (!text(identity).startsWith(MODEL)) {
      return fail('anytone/d878uvii:error.notRadio')
    }
    const result = await transfer(read, identity, write)
    if (written && result.ok) {
      return (await close(STORE_TIMEOUT_MS).catch(() => false)) ? result : fail('anytone/d878uvii:error.notConfirmed')
    }
    return result
  } catch (e) {
    if (written) {
      return fail('anytone/d878uvii:guide.writeStopped')
    }
    if (e instanceof LinkError) {
      return e.kind === 'closed'
        ? fail('error.closed')
        : open
          ? fail('anytone/d878uvii:error.stopped', { ...progress })
          : fail('anytone/d878uvii:error.noAnswer')
    }
    return fail('error.other', { message: e instanceof Error ? e.message : String(e) })
  } finally {
    // Also after an error or when the user stops: the radio would stay in PC mode.
    if (open && !written) {
      await close(TIMEOUT_MS).catch(() => undefined)
    }
  }
}

/** Reads what the editor changes, and only the items in use, into a file. */
export const receiveImage = (link: Link, onProgress: (received: number, total: number) => void): Promise<Result<Uint8Array>> => {
  const progress = { received: 0, total: 0 }
  return inSession(link, progress, async (read, identity) => {
    const file = new Uint8Array(FILE_LENGTH).fill(0xff, HEADER_LENGTH)
    file.set(ascii(MAGIC))
    file.set(identity, MAGIC.length)
    const readAll = async (areas: readonly Area[]): Promise<boolean> => {
      progress.total += areas.reduce((sum, [, length]) => sum + length, 0)
      for (const [address, length] of areas) {
        const whole = await read(address, length, (block, at) => {
          file.set(block, offsetOf(at, block.length))
          progress.received += block.length
          onProgress(progress.received, progress.total)
        })
        if (!whole) {
          return false
        }
      }
      return true
    }
    return (await readAll(FIRST_AREAS)) && (await readAll(areasInUse({ fileName: '', bytes: file })))
      ? ok(file)
      : fail('anytone/d878uvii:error.checksum')
  })
}
