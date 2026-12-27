// Pixels of two bytes, big-endian: 5 bits of red, 6 of green, 5 of blue.

/** Red, green, blue and opaque, of the pixel at an offset. */
export const readPixel = (bytes: Uint8Array, offset: number): [number, number, number, number] => {
  const value = (bytes[offset] ?? 0) * 256 + (bytes[offset + 1] ?? 0)
  return [((value >> 11) * 255) / 31, (((value >> 5) & 63) * 255) / 63, ((value & 31) * 255) / 31, 255]
}

export const pixelBytes = (red: number, green: number, blue: number): [number, number] => {
  const value = ((red >> 3) << 11) | ((green >> 2) << 5) | (blue >> 3)
  return [value >> 8, value & 0xff]
}
