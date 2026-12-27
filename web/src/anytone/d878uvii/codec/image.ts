// The part of the AT-D878UVII Plus's memory that this editor changes, as it keeps it and saves it.
//
// A file holds 16 bytes naming its format, the 16 bytes the radio identifies itself with, and then the areas of
// AREAS, one after the other. Of the numbered items only the ones in use are read from the radio (serial/clone.ts);
// the rest of their areas is 0xFF, as memory never written. Numbers are little-endian; frequencies and DMR IDs are
// BCD, big-endian.

import { fail, ok, type Result } from '../../../codec/result'

export interface D878Image {
  fileName: string
  bytes: Uint8Array
  /**
   * For each table with items moved or removed, by its id: the place that the item now in each place had when
   * loaded, or -1 for a new one (arrange.ts).
   */
  origins?: Readonly<Record<string, readonly number[]>>
}

/** Names this format, and its version in the last character. */
export const MAGIC = 'WebCPS D878UVII3'
export const IDENTITY_LENGTH = 16
/** How the radio starts its identification; the D878UV (first model) has a 0 in place of the 2. */
export const MODEL = 'ID878UV2'
export const HEADER_LENGTH = MAGIC.length + IDENTITY_LENGTH

/** A part of the radio's memory. */
export type Area = readonly [address: number, length: number]

const BANK_STEP = 0x40000
const banks = (start: number, count: number, length: number): Area[] =>
  Array.from({ length: count }, (_, i) => [start + i * BANK_STEP, length])

/** With the encryption keys and the startup password. */
export const AREAS: readonly Area[] = [
  ...banks(0x800000, 32, 0x4000), // channels, and their second parts
  [0x1000000, 0x1f400], // members of the zones
  [0x1040000, 0x1f40], // roaming channels
  [0x1042000, 0x20], // roaming channels in use
  [0x1042080, 0x10], // roaming zones in use
  [0x1043000, 0x2000], // roaming zones
  ...banks(0x1080000, 16, 0x2000), // scan lists
  [0x1640000, 0x640], // order of the quick messages
  [0x1640800, 0x90], // quick messages in use
  ...banks(0x2140000, 13, 0x800), // quick messages
  [0x2480000, 0x230], // FM stations
  [0x24c0000, 0x12a0], // 5-tone, DTMF and 2-tone
  [0x24c1300, 0xa00], // zones, radio IDs, scan lists and channels in use; hidden zones, alarm, basic keys
  [0x24c2000, 0x610], // offsets of the repeaters, 2-tone functions
  [0x24c4000, 0x4000], // AES keys
  [0x24c8000, 0x20], // AES keys in use
  [0x2500000, 0x100], // general settings
  [0x2500100, 0x400], // channel selected in each zone
  [0x2500500, 0x100], // DTMF codes
  [0x2500600, 0x30], // startup text and password
  [0x2501000, 0x240], // APRS
  [0x2501280, 0x30], // text of the digital APRS
  [0x2501400, 0x80], // more general settings
  [0x2501800, 0x100], // APRS filters
  [0x2504000, 0x400], // places of the GPS roaming
  [0x2540000, 0x1f40], // names of the zones
  [0x2580000, 0x1f40], // radio IDs
  [0x2582000, 0x20], // primary ID
  [0x25c0000, 0xb30], // hot keys, quick calls and status messages; receive groups in use
  [0x25c0c00, 0xff0], // ARC4 keys
  [0x25c1c00, 0x20], // ARC4 keys in use
  [0x2600000, 0x9c50], // order of the talk groups
  [0x2640000, 0x4f0], // talk groups in use
  ...banks(0x2680000, 10, 100_000), // talk groups
  [0x2900000, 0x180], // analog contacts in use
  [0x2940000, 0xc00], // analog contacts
  [0x2980000, 0x1f400], // receive groups
  [0x4800000, 80_000], // talk groups sorted by ID
]

const starts: number[] = []
let end = HEADER_LENGTH
for (const [, length] of AREAS) {
  starts.push(end)
  end += length
}
export const FILE_LENGTH = end

/** Where bytes of the radio's memory, all in one area, are in the file. */
export const offsetOf = (address: number, length = 1): number => {
  const area = AREAS.findIndex(([start, size]) => address >= start && address + length <= start + size)
  const [start] = AREAS[area] ?? []
  const offset = starts[area]
  if (start === undefined || offset === undefined) {
    throw new RangeError(`address ${address.toString(16)} is not in the file`)
  }
  return offset + address - start
}

/** The place of an item in banks that are two slots apart. */
export const inBanks = (start: number, perBank: number, length: number) => (index: number): number =>
  start + Math.floor(index / perBank) * BANK_STEP + (index % perBank) * length

export const text = (bytes: Uint8Array): string => String.fromCharCode(...bytes)

export const loadImage = (fileName: string, bytes: Uint8Array): Result<D878Image> =>
  text(bytes.subarray(0, MAGIC.length)) !== MAGIC || !text(bytes.subarray(MAGIC.length, HEADER_LENGTH)).startsWith(MODEL)
    ? fail('anytone/d878uvii:error.notImage')
    : bytes.length === FILE_LENGTH
      ? ok({ fileName, bytes })
      : fail('anytone/d878uvii:error.damaged')

/** Bytes of the radio's memory, all in one area; not a copy. */
export const bytesAt = (image: D878Image, address: number, length: number): Uint8Array => {
  const offset = offsetOf(address, length)
  return image.bytes.subarray(offset, offset + length)
}

export type Patch = readonly [address: number, bytes: ArrayLike<number>]

/** A copy of the image with some bytes replaced; the same image when there is nothing to replace. */
export const patchImage = (image: D878Image, patches: readonly Patch[]): D878Image => {
  if (patches.length === 0) {
    return image
  }
  const bytes = image.bytes.slice()
  for (const [address, patch] of patches) {
    bytes.set(patch, offsetOf(address, patch.length))
  }
  return { ...image, bytes }
}

export const areasChanged = (a: D878Image, b: D878Image, areas: readonly Area[]): boolean =>
  areas.some(([address, length]) => {
    const [left, right] = [bytesAt(a, address, length), bytesAt(b, address, length)]
    return left.some((byte, i) => byte !== right[i])
  })

export const copyAreas = (image: D878Image, source: D878Image, areas: readonly Area[]): D878Image =>
  patchImage(image, areas.map(([address, length]) => [address, bytesAt(source, address, length)]))

export const byteAt = (bytes: Uint8Array, index: number): number => bytes[index] ?? 0

export const readNumber = (bytes: Uint8Array, offset: number, length: number): number => {
  let value = 0
  for (let i = length - 1; i >= 0; i--) {
    value = value * 256 + byteAt(bytes, offset + i)
  }
  return value
}
export const numberBytes = (value: number, length: number): number[] =>
  Array.from({ length }, (_, i) => Math.floor(value / 256 ** i) & 0xff)

/** Eight decimal digits in four bytes; null when they are not digits, as in memory never written. */
export const readBcd = (bytes: Uint8Array, offset: number): number | null => {
  const digits = Array.from(bytes.subarray(offset, offset + 4), (b) => b.toString(16).padStart(2, '0')).join('')
  return /^\d{8}$/.test(digits) ? Number(digits) : null
}
export const bcdBytes = (value: number): number[] =>
  (String(value).padStart(8, '0').match(/../g) ?? []).map((pair) => Number.parseInt(pair, 16))
