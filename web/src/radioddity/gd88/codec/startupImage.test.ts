import { describe, expect, it } from 'vitest'
import { pixelsOf, readStartupImage, SPACE, withPixels } from './startupImage'

/** Made up: 40 x 30 pixels of every kind, then other data in the same page and after it. */
const memory = Uint8Array.from({ length: SPACE }, (_, i) => (i * 37 + (i >> 8)) & 0xff)
memory.set([0x10, 0x10, 0, 40, 0, 30, 1, 0x1b, 0xf8, 0x00, 0x07, 0xe0, 0x00, 0x1f, 0xff, 0xff])

describe('the startup image', () => {
  const read = readStartupImage(memory)
  if (!read.ok) throw new Error(read.error.key)
  const image = read.value

  it('is found, with its whole pages', () => {
    expect(image).toMatchObject({ width: 40, height: 30 })
    expect(image.bytes).toEqual(memory.slice(0, 4096))
    expect([...pixelsOf(image).subarray(0, 16)]).toEqual([255, 0, 0, 255, 0, 255, 0, 255, 0, 0, 255, 255, 255, 255, 255, 255])
  })

  it('is the same once its pixels are put back, and only they change', () => {
    expect(withPixels(image, pixelsOf(image)).bytes).toEqual(image.bytes)
    const black = withPixels(image, new Uint8ClampedArray(40 * 30 * 4))
    expect(black.bytes.slice(0, 8)).toEqual(image.bytes.slice(0, 8))
    expect(black.bytes.slice(8, 2408).every((byte) => byte === 0)).toBe(true)
    expect(black.bytes.slice(2408)).toEqual(image.bytes.slice(2408))
    expect(() => withPixels(image, new Uint8ClampedArray(4))).toThrow(RangeError)
  })

  it('is refused when it is not one, or does not fit', () => {
    const changed = (at: number, value: number) => readStartupImage(memory.with(at, value)).ok
    expect(changed(0, 0xff)).toBe(false)
    expect(changed(2, 1)).toBe(true)
    expect(changed(2, 4)).toBe(false)
    expect(changed(3, 0)).toBe(false)
  })
})
