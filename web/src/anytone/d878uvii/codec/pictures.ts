// The pictures of the AT-D878UVII Plus: the one of the startup and the two backgrounds of the standby screen, of
// 160 x 128 pixels of two bytes (rgb565.ts), by columns from the left, each from the top.
//
// From descriptions of this memory only: no radio with a picture of its own was read yet.

import { fail, ok, type Result } from '../../../codec/result'
import { pixelBytes, readPixel } from '../../../codec/rgb565'

export const PICTURES = { startup: 0x2ac0000, background1: 0x2b00000, background2: 0x2b80000 } as const
export type PictureId = keyof typeof PICTURES

const WIDTH = 160
const HEIGHT = 128
export const PICTURE_LENGTH = WIDTH * HEIGHT * 2

interface Picture {
  width: number
  height: number
  bytes: Uint8Array
}
export const BLANK: Picture = { width: WIDTH, height: HEIGHT, bytes: new Uint8Array(PICTURE_LENGTH).fill(0xff) }

export const readPicture = (bytes: Uint8Array): Result<Picture> =>
  bytes.length !== PICTURE_LENGTH
    ? fail('anytone/d878uvii:error.damaged')
    : bytes.every((b) => b === 0xff)
      ? fail('anytone/d878uvii:pictures.none')
      : ok({ ...BLANK, bytes })

const pixels = Array.from({ length: WIDTH * HEIGHT }, (_, i) => ({ stored: ((i % WIDTH) * HEIGHT + Math.floor(i / WIDTH)) * 2, shown: i * 4 }))

export const pixelsOf = ({ bytes }: Picture): Uint8ClampedArray<ArrayBuffer> => {
  const shownPixels = new Uint8ClampedArray(pixels.length * 4)
  for (const { stored, shown } of pixels) shownPixels.set(readPixel(bytes, stored), shown)
  return shownPixels
}

export const withPixels = (picture: Picture, next: Uint8ClampedArray): Picture => {
  if (next.length !== pixels.length * 4) {
    throw new RangeError(`${next.length} bytes of pixels`)
  }
  const bytes = new Uint8Array(PICTURE_LENGTH)
  for (const { stored, shown } of pixels) {
    const [red = 0, green = 0, blue = 0] = next.subarray(shown, shown + 3)
    bytes.set(pixelBytes(red, green, blue), stored)
  }
  return { ...picture, bytes }
}
