// The picture the GD-88 shows when it is turned on. Eight bytes come first: 10 10, the width and the height
// (2 bytes each, big-endian), 01 1B; then the pixels by rows, 2 bytes each, big-endian: 5 bits of red, 6 of
// green, 5 of blue. The radio fills the rest of the screen with the colour of the first pixel.
//
// Other things follow it in the memory, so a new picture has the size of the one that is there.

import { fail, ok, type Result } from '../../../codec/result'
import { byteAt, PAGE_SIZE } from './image'

const HEADER = 8
/** What is read: enough for 160 x 128 pixels, the largest picture known for these radios. */
export const SPACE = 21 * PAGE_SIZE

export interface StartupImage {
  width: number
  height: number
  /** As the radio holds it, up to the end of its last page. */
  bytes: Uint8Array
}

/** Finds the picture in what the radio sent. */
export const readStartupImage = (memory: Uint8Array): Result<StartupImage> => {
  const width = byteAt(memory, 2) * 256 + byteAt(memory, 3)
  const height = byteAt(memory, 4) * 256 + byteAt(memory, 5)
  const end = HEADER + width * height * 2
  const known = byteAt(memory, 0) === 0x10 && byteAt(memory, 1) === 0x10 && byteAt(memory, 6) === 1 && byteAt(memory, 7) === 0x1b
  return known && end > HEADER && end <= memory.length
    ? ok({ width, height, bytes: memory.slice(0, Math.ceil(end / PAGE_SIZE) * PAGE_SIZE) })
    : fail('radioddity/gd88:startup.unknown')
}

/** The pixels, 4 bytes each: red, green, blue and opaque. */
export const pixelsOf = ({ width, height, bytes }: StartupImage): Uint8ClampedArray<ArrayBuffer> => {
  const pixels = new Uint8ClampedArray(width * height * 4)
  for (let i = 0; i < width * height; i++) {
    const value = byteAt(bytes, HEADER + i * 2) * 256 + byteAt(bytes, HEADER + i * 2 + 1)
    pixels.set([((value >> 11) * 255) / 31, (((value >> 5) & 63) * 255) / 63, ((value & 31) * 255) / 31, 255], i * 4)
  }
  return pixels
}

/** Another picture of the same size, with the pixels as `pixelsOf` gives them. */
export const withPixels = (image: StartupImage, pixels: Uint8ClampedArray): StartupImage => {
  if (pixels.length !== image.width * image.height * 4) {
    throw new RangeError(`${pixels.length} bytes of pixels`)
  }
  const bytes = image.bytes.slice()
  for (let i = 0; i < pixels.length / 4; i++) {
    const [red = 0, green = 0, blue = 0] = pixels.subarray(i * 4)
    const value = ((red >> 3) << 11) | ((green >> 2) << 5) | (blue >> 3)
    bytes.set([value >> 8, value & 0xff], HEADER + i * 2)
  }
  return { ...image, bytes }
}
