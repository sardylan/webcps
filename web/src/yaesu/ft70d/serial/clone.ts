// The FT-70D's cable transfer of its memory, both ways (doc/analysis/FT70D/ft70d-format.md);
// checked both ways on a radio.
//
// 38400 baud, 8N1, no flow control. Unlike the FTM-100D there are no frames: the sender sends a
// 10-byte identification frame (model code AH51G, CPU type, 0, country, expansion) and the
// receiver answers one ACK byte (0x06); then the sender streams the 65,216-byte buffer and one
// check byte, the 8-bit sum of the identification and the buffer, with no further answer.
//
// Pure: the serial port is reached through a `Link`, so the protocol is tested with a simulated
// radio.

import { BUFFER_SIZE, hasModelCode, ID_LENGTH, transferChecksum } from '../codec/image'
import { fail, ok, type Result } from '../../../codec/result'
import { LinkError, pause, type Link } from '../../../serial/link'

export const BAUD_RATE = 38_400
export const ACK = 0x06
/** The buffer is read and written in pieces of this size. */
export const CHUNK_SIZE = 64

/** The user starts the radio after this page: wait long for it. */
export const FIRST_BYTE_TIMEOUT_MS = 60_000
/** Bytes that may come before the identification: noise when the line starts, or an echoed ACK. */
const MAX_STRAY = 16
const NOT_FT70D = 'yaesu/ft70d:error.notRadio'
/** Longest wait for each piece. */
export const CHUNK_TIMEOUT_MS = 5_000
/** When writing, the radio is already waiting, so its ACK comes sooner. */
export const ACK_TIMEOUT_MS = 10_000
/** Pauses when writing: 2 s after the ACK, then 15 ms before each piece. */
export const AFTER_ACK_MS = 2_000
export const CHUNK_GAP_MS = 15
/** After the check byte, the port stays open a moment so the radio gets the end of the memory. */
export const AFTER_END_MS = 1_000

/** Bytes of a whole transfer, for the progress bar. */
export const TRANSFER_SIZE = ID_LENGTH + BUFFER_SIZE + 1

/**
 * Receives the radio's memory: the identification frame followed by the buffer (ID_LENGTH +
 * BUFFER_SIZE bytes), or what went wrong, for the user to act on.
 */
export const receiveImage = async (link: Link, onProgress: (received: number, total: number) => void): Promise<Result<Uint8Array>> => {
  const out = new Uint8Array(ID_LENGTH + BUFFER_SIZE)
  let received = 0
  let arrived = 0
  try {
    // The last bytes that arrived, until they are the identification: stray ones are pushed out.
    const id = new Uint8Array(ID_LENGTH)
    while (!hasModelCode(id)) {
      if (arrived === ID_LENGTH + MAX_STRAY) {
        return fail(NOT_FT70D)
      }
      // A stray byte may come long before the user starts the radio.
      const next = await link.read(1, arrived < ID_LENGTH ? FIRST_BYTE_TIMEOUT_MS : CHUNK_TIMEOUT_MS)
      id.copyWithin(0, 1)
      id.set(next, ID_LENGTH - 1)
      arrived++
    }
    out.set(id)
    received = ID_LENGTH
    onProgress(received, TRANSFER_SIZE)
    await link.write(Uint8Array.of(ACK))
    for (let offset = 0; offset < BUFFER_SIZE; offset += CHUNK_SIZE) {
      out.set(await link.read(CHUNK_SIZE, CHUNK_TIMEOUT_MS), ID_LENGTH + offset)
      received += CHUNK_SIZE
      onProgress(received, TRANSFER_SIZE)
    }
    const [check] = await link.read(1, CHUNK_TIMEOUT_MS)
    if (check !== transferChecksum(id, out.subarray(ID_LENGTH))) {
      return fail('yaesu/ft70d:error.checksum')
    }
    onProgress(TRANSFER_SIZE, TRANSFER_SIZE)
  } catch (e) {
    if (e instanceof LinkError) {
      if (e.kind === 'timeout' && received === 0 && arrived >= ID_LENGTH) {
        return fail(NOT_FT70D)
      }
      return e.kind === 'closed'
        ? fail('error.closed')
        : received === 0
          ? fail('error.nothingArrived', { seconds: FIRST_BYTE_TIMEOUT_MS / 1000 })
          : fail('yaesu/ft70d:error.stopped', { received, total: TRANSFER_SIZE })
    }
    return fail('error.other', { message: e instanceof Error ? e.message : String(e) })
  }
  return ok(out)
}

/**
 * Sends the identification frame and the buffer to a radio already waiting for them. Returns
 * what went wrong, for the user to act on.
 */
export const sendImage = async (
  link: Link,
  id: Uint8Array,
  buffer: Uint8Array,
  onProgress: (sent: number, total: number) => void,
  timing: { afterAckMs: number; gapMs: number; afterEndMs: number } = {
    afterAckMs: AFTER_ACK_MS,
    gapMs: CHUNK_GAP_MS,
    afterEndMs: AFTER_END_MS,
  },
): Promise<Result<void>> => {
  if (id.length !== ID_LENGTH || !hasModelCode(id) || buffer.length !== BUFFER_SIZE) {
    return fail('yaesu/ft70d:error.wholeMemory')
  }
  let sent = 0
  try {
    await link.write(id)
    let [reply] = await link.read(1, ACK_TIMEOUT_MS)
    // A cable that echoes sends the identification back first.
    if (reply === id[0]) {
      await link.read(ID_LENGTH - 1, ACK_TIMEOUT_MS)
      ;[reply] = await link.read(1, ACK_TIMEOUT_MS)
    }
    if (reply !== ACK) {
      return fail('yaesu/ft70d:error.refused', { answer: `0x${(reply ?? 0).toString(16).padStart(2, '0')}` })
    }
    sent = ID_LENGTH
    onProgress(sent, TRANSFER_SIZE)
    await pause(timing.afterAckMs)
    for (let offset = 0; offset < BUFFER_SIZE; offset += CHUNK_SIZE) {
      await pause(timing.gapMs)
      await link.write(buffer.subarray(offset, offset + CHUNK_SIZE))
      sent += CHUNK_SIZE
      onProgress(sent, TRANSFER_SIZE)
    }
    await link.write(Uint8Array.of(transferChecksum(id, buffer)))
    await pause(timing.afterEndMs)
    onProgress(TRANSFER_SIZE, TRANSFER_SIZE)
  } catch (e) {
    if (e instanceof LinkError) {
      return fail(e.kind === 'closed' ? 'error.closedWriting' : 'yaesu/ft70d:error.noAnswer')
    }
    return fail('error.other', { message: e instanceof Error ? e.message : String(e) })
  }
  return ok(undefined)
}
