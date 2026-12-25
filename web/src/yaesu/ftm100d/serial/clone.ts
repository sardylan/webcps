// The radio's cable transfer of its memory, both ways (doc/analysis/FTM100D/ftm100d-dat-format.md
// §9); both directions checked on an FTM-100D
// with doc/analysis/FTM100D/read_radio.py and write_radio.py, and with the page.
//
// 38400 baud, 8N1, no flow control. The radio sends 131-byte frames: 2 header bytes, 128 bytes of
// payload and an 8-bit sum of the first 130 bytes. The receiver answers each frame with one ACK
// byte (0x06). Order: the identification frame (header 00 00, image bytes 0..10 in the payload),
// the image in 128-byte chunks from offset 256 to the end except offset 1024, the chunk at offset
// 128 (header FF FD), and the end frame (header FF FE). Chunk headers are the offset as 16 bits,
// truncated past 65535. The radio's end frame repeats the payload of the frame before it; the
// payload of an end frame means nothing, and the PC sends zeros.
//
// Pure: the serial port is reached through a `Link`, so the protocol is tested with a simulated
// radio.

import { FULL_SIZE_BYTES, MODEL_CODE } from '../codec/image'
import { fail, ok, type Result } from '../../../codec/result'
import { checksum, LinkError, pause, type Link } from '../../../serial/link'

export { checksum, LinkError, type Link } from '../../../serial/link'

export const BAUD_RATE = 38_400
export const FRAME_SIZE = 131
export const CHUNK_SIZE = 128
export const ACK = 0x06

/** Image bytes the identification frame carries: model code, 1, 0, region, model pattern, version table. */
const ID_LENGTH = 11
/** Header checksum of the image: sum of bytes 0..126, at 127. */
const HEADER_CHECKSUM = 127

/**
 * The radio's adjustment block (1024..1151): never sent over the cable. In an image read
 * from the radio it holds 0xFF, so such an image must not be restored as an SD-card backup.
 */
export const ADJUST_OFFSET = 1024

/** Long waits: the user starts the radio after this page. */
export const FIRST_FRAME_TIMEOUT_MS = 60_000
export const FRAME_TIMEOUT_MS = 2_000

/** When writing, the radio is already waiting, so its ACKs come sooner. */
export const FIRST_ACK_TIMEOUT_MS = 10_000
export const ACK_TIMEOUT_MS = 3_000
/** Pause before each frame after the first. */
export const FRAME_GAP_MS = 10

/** Offsets of the data chunks, in the order the radio sends them. */
export const chunkOffsets = (): number[] => {
  const offsets: number[] = []
  for (let offset = 2 * CHUNK_SIZE; offset < FULL_SIZE_BYTES; offset += CHUNK_SIZE) {
    if (offset !== ADJUST_OFFSET) {
      offsets.push(offset)
    }
  }
  offsets.push(CHUNK_SIZE)
  return offsets
}

/** Frames of a whole transfer: identification, data chunks, end. */
export const FRAME_COUNT = chunkOffsets().length + 2
/** Bytes the radio sends in a whole transfer, for the progress bar. */
export const TRANSFER_SIZE = FRAME_COUNT * FRAME_SIZE

/** Builds a frame (the same both ways). */
export const makeFrame = (header0: number, header1: number, payload: Uint8Array): Uint8Array => {
  const frame = new Uint8Array(FRAME_SIZE)
  frame[0] = header0
  frame[1] = header1
  frame.set(payload.subarray(0, CHUNK_SIZE), 2)
  frame[FRAME_SIZE - 1] = checksum(frame, FRAME_SIZE - 1)
  return frame
}

const ID_PREFIX = [...MODEL_CODE].map((c) => c.charCodeAt(0)).concat([0x01, 0x00])

const isIdFrame = (frame: Uint8Array): boolean =>
  frame[0] === 0 && frame[1] === 0 && ID_PREFIX.every((b, i) => frame[2 + i] === b)

/**
 * Receives the radio's memory. Returns the full 76,800-byte image, or what went wrong in words
 * the user can act on. `onProgress` gets the bytes received so far and TRANSFER_SIZE.
 */
export const receiveImage = async (
  link: Link,
  onProgress: (received: number, total: number) => void,
): Promise<Result<Uint8Array>> => {
  const image = new Uint8Array(FULL_SIZE_BYTES)
  image.fill(0xff, ADJUST_OFFSET, ADJUST_OFFSET + CHUNK_SIZE)
  let frames = 0

  const receive = async (timeoutMs: number): Promise<Uint8Array> => {
    const frame = await link.read(FRAME_SIZE, timeoutMs)
    if (checksum(frame, FRAME_SIZE - 1) !== frame[FRAME_SIZE - 1]) {
      throw new Error(
        `A block from the radio arrived damaged (wrong checksum, block ${frames + 1} of ${FRAME_COUNT}). Check the cable and try again.`,
      )
    }
    await link.write(Uint8Array.of(ACK))
    frames += 1
    onProgress(frames * FRAME_SIZE, TRANSFER_SIZE)
    return frame
  }

  try {
    const id = await receive(FIRST_FRAME_TIMEOUT_MS)
    if (!isIdFrame(id)) {
      return fail('The radio answered, but not as an FTM-100D: its identification is not the expected one.')
    }
    image.set(id.subarray(2, 2 + ID_LENGTH), 0)
    for (const offset of chunkOffsets()) {
      image.set((await receive(FRAME_TIMEOUT_MS)).subarray(2, 2 + CHUNK_SIZE), offset)
    }
    await receive(FRAME_TIMEOUT_MS)
  } catch (e) {
    if (e instanceof LinkError) {
      return fail(
        e.kind === 'closed'
          ? 'The serial port was closed before the transfer ended.'
          : frames === 0
            ? `Nothing arrived from the radio in ${FIRST_FRAME_TIMEOUT_MS / 1000} seconds. Check the cable and the port, and start sending on the radio after pressing Start reading.`
            : `The radio stopped sending (block ${frames + 1} of ${FRAME_COUNT}). Check the cable and try again.`,
      )
    }
    return fail(e instanceof Error ? e.message : String(e))
  }

  // The header bytes after the identification are zero; byte 127 is their checksum, as in a
  // backup written by the radio.
  image[HEADER_CHECKSUM] = checksum(image, HEADER_CHECKSUM)
  return ok(image)
}

/** Header of the chunk at an offset: the offset as 16 bits, truncated past 65535; FF FD for 128. */
const chunkHeader = (offset: number): [number, number] =>
  offset === CHUNK_SIZE ? [0xff, 0xfd] : [(offset >> 8) & 0xff, offset & 0xff]

/** The frames that send an image, in order. */
export const imageFrames = (image: Uint8Array): Uint8Array[] => {
  const id = new Uint8Array(CHUNK_SIZE)
  id.set(image.subarray(0, ID_LENGTH))
  return [
    makeFrame(0x00, 0x00, id),
    ...chunkOffsets().map((offset) => makeFrame(...chunkHeader(offset), image.subarray(offset, offset + CHUNK_SIZE))),
    makeFrame(0xff, 0xfe, new Uint8Array(CHUNK_SIZE)),
  ]
}

/**
 * Sends a full image to a radio already waiting for it (CLONE, "Other → This radio"). The
 * header bytes 11..127 and the adjustment block are not sent: the radio keeps its
 * own. Returns what went wrong in words the user can act on.
 */
export const sendImage = async (
  link: Link,
  image: Uint8Array,
  onProgress: (sent: number, total: number) => void,
): Promise<Result<void>> => {
  if (image.length !== FULL_SIZE_BYTES || !ID_PREFIX.every((b, i) => image[i] === b)) {
    return fail('Only a full FTM-100D image can be written to the radio (not a memory or setup backup).')
  }
  const frames = imageFrames(image)
  let sent = 0
  try {
    for (const frame of frames) {
      if (sent > 0) {
        await pause(FRAME_GAP_MS)
      }
      await link.write(frame)
      const [reply] = await link.read(1, sent === 0 ? FIRST_ACK_TIMEOUT_MS : ACK_TIMEOUT_MS)
      if (reply !== ACK) {
        return fail(
          `The radio refused block ${sent + 1} of ${FRAME_COUNT} (answer 0x${(reply ?? 0).toString(16).padStart(2, '0')}). Its memory may be incomplete: write again.`,
        )
      }
      sent += 1
      onProgress(sent * FRAME_SIZE, TRANSFER_SIZE)
    }
  } catch (e) {
    if (e instanceof LinkError) {
      return fail(
        e.kind === 'closed'
          ? 'The serial port was closed before the transfer ended. The radio\'s memory may be incomplete: write again.'
          : sent === 0
            ? 'The radio did not answer. Put it in CLONE, "Other → This radio", press OK on the radio, then start writing.'
            : `The radio stopped answering (block ${sent + 1} of ${FRAME_COUNT}). Its memory may be incomplete: write again.`,
      )
    }
    return fail(e instanceof Error ? e.message : String(e))
  }
  return ok(undefined)
}
