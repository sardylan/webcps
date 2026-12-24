// Test helper: an FT-70D buffer built from doc/analysis/FT70D/ft70d-format.md, with the blocks the radio sums holding their
// sums, memory 1 as the radio's record of a new memory and a few channels written.
import { BUFFER_SIZE, ID_LENGTH, transferChecksum } from './image'

const sumInto = (buffer: Uint8Array, offset: number, length: number) => {
  buffer[offset + length - 1] = buffer.subarray(offset, offset + length - 1).reduce((s, b) => s + b, 0) & 0xff
}

/** Memory 1 as a new memory: 145.000 MHz, FM, 12.5 kHz step, AMS, high power. */
export const DEFAULT_RECORD = Uint8Array.of(
  0x05, 0x04, 0x14, 0x50, 0x00, 0xd0, 0x00, 0x00, ...new Array<number>(16).fill(0xff), 0x00, 0x06, 0x00, 0x0c, 0x00, 0x0d, 0x80, 0x18,
)

export const sampleBuffer = (): Uint8Array => {
  const buffer = new Uint8Array(BUFFER_SIZE).fill(0xff)
  buffer.fill(0x00, 10_240, 10_240 + 1110)
  for (const [offset, length] of [[1472, 64], [1536, 64], [1600, 128], [1728, 128]] as const) {
    buffer.fill(0, offset, offset + length)
    buffer[offset + 2] = 0xff
    buffer[offset + 3] = 0xff
    sumInto(buffer, offset, length)
  }
  // Memory 1: the default record, in use.
  buffer.set(DEFAULT_RECORD, 11_584)
  buffer[10_240] = 0x03
  // Memory 2: "IR0UGN" 430.0625 MHz (12.5 kHz step), −1.6 MHz, tone SQL 88.5 Hz, DN, low power,
  // skipped.
  buffer.set(
    Uint8Array.of(
      0x85, 0x14, 0x43, 0x00, 0x62, 0x62, 0x00, 0x00, ...[...'IR0UGN'].map((c) => c.charCodeAt(0)), ...new Array<number>(10).fill(0xff),
      0x00, 0x16, 0x00, 0x08, 0x00, 0x0d, 0x00, 0x18,
    ),
    11_584 + 32,
  )
  buffer[10_241] = 0x07
  // PMS L1: 144.000 MHz, switched off.
  buffer.set(DEFAULT_RECORD, 43_584)
  buffer.set(Uint8Array.of(0x14, 0x40, 0x00), 43_584 + 2)
  buffer[10_240 + 1000] = 0x02
  // Settings: callsign "IK0ABC", mic gain level 5, APO 1.5 h.
  buffer.set([...'IK0ABC'].map((c) => c.charCodeAt(0)), 52_928 + 6)
  buffer[1088 + 141] = 4
  buffer[1088 + 115] = 3
  return buffer
}

export const SAMPLE_ID = Uint8Array.of(0x41, 0x48, 0x35, 0x31, 0x47, 0x02, 0x00, 0x00, 0x00, 0x00)

/** The image as the radio sends it, or as CHIRP saves it. */
export const sampleImageFile = (buffer = sampleBuffer(), trailer = new Uint8Array(0)): Uint8Array => {
  const out = new Uint8Array(ID_LENGTH + BUFFER_SIZE + 1 + trailer.length)
  out.set(SAMPLE_ID)
  out.set(buffer, ID_LENGTH)
  out[ID_LENGTH + BUFFER_SIZE] = transferChecksum(SAMPLE_ID, buffer)
  out.set(trailer, ID_LENGTH + BUFFER_SIZE + 1)
  return out
}
