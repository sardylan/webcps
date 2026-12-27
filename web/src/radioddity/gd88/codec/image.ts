// A GD-88 memory image: what the radio sends through the cable, and what a `.bin` file holds.
// Offsets everywhere in this folder are offsets in it; numbers are little-endian.
//
// The settings and lists have fixed places. At the end come the contacts, then the zones and then the
// channels of each zone, whose places depend on how many contacts and zones there are.

import { fail, ok, type Result } from '../../../codec/result'

/** The image is a whole number of pages: the radio sends and receives nothing smaller. */
export const PAGE_SIZE = 2_048
/** The most pages the known programs write at once. */
export const MAX_PAGES = 255
/** Zones, channels and most lists are made of records of this length. */
export const RECORD_LENGTH = 32
export const CONTACT_LENGTH = 16
export const CONTACTS = 0x1b400
const KIB = 1_024

const MODEL = { offset: 0x20, end: 0x4f }
export const ZONE_COUNT = 0x138f
export const CHANNEL_COUNT = 0x1391
export const CONTACT_COUNT = 0x1393

export interface Gd88Image {
  fileName: string
  bytes: Uint8Array
  /**
   * Once zones or channels were added, removed or moved: for each zone and channel, the place it was
   * loaded from (zone + channel x 0x10000, from 0), or null for a new one. Missing while all are in place.
   */
  origins?: readonly (readonly (number | null)[])[]
  /** The same for the zones: the place each was loaded from. */
  zoneOrigins?: readonly (number | null)[]
  /** Once contacts were added, removed or moved: for each one, the number it was loaded with, or null for a new one. */
  contactOrigins?: readonly (number | null)[]
  /** Once RX groups or scan lists were moved: for each place, from the first, the one its list was loaded from. */
  rxGroupOrigins?: readonly number[]
  scanListOrigins?: readonly number[]
}

/** One of these is in the model or firmware of a GD-88; radios of the same family have others. */
const MODEL_CODES = ['880', 'EHRSAB', 'EHPSAB', 'EOPSAB']
export const isGd88 = (text: string): boolean => MODEL_CODES.some((code) => text.includes(code))

export const byteAt = (bytes: Uint8Array, offset: number): number => bytes[offset] ?? 0
export const readNumber = (bytes: Uint8Array, offset: number, length: number): number =>
  bytes.subarray(offset, offset + length).reduceRight((value, byte) => value * 256 + byte, 0)

/** The bytes of a number, as `readNumber` reads it. */
export const numberBytes = (value: number, length: number): Uint8Array =>
  Uint8Array.from({ length }, (_, i) => Math.floor(value / 256 ** i) & 0xff)

export const contactCount = (image: Gd88Image): number => readNumber(image.bytes, CONTACT_COUNT, 2)
export const zoneCount = (image: Gd88Image): number => readNumber(image.bytes, ZONE_COUNT, 2)

/** Where the zones start: after the contacts, at the start of a page. */
export const zonesOffsetAfter = (contacts: number): number => {
  const kib = Math.ceil((contacts * CONTACT_LENGTH) / KIB)
  return CONTACTS + (kib % 2 === 0 ? kib + 1 : kib) * KIB
}
export const zonesOffset = (image: Gd88Image): number => zonesOffsetAfter(contactCount(image))

/** A zone's channels: the place of the first record, counted from 1 at the start of the zones, and how many. */
export const zoneChannels = (image: Gd88Image, zone: number): { offset: number; count: number } => {
  const start = zonesOffset(image)
  const record = start + zone * RECORD_LENGTH
  return {
    offset: start + (readNumber(image.bytes, record + 0x0d, 2) - 1) * RECORD_LENGTH,
    count: readNumber(image.bytes, record + 0x0f, 2),
  }
}

/** The place a channel was loaded from, as in `origins`. */
export const originOf = (image: Gd88Image, zone: number, index: number): number | null =>
  image.origins ? (image.origins[zone]?.[index] ?? null) : zone + index * 0x10000

/** Each zone's channels follow the ones of the zone before, and nothing is past the end. */
const isWhole = (image: Gd88Image): boolean => {
  const zones = zoneCount(image)
  let next = zonesOffset(image) + zones * RECORD_LENGTH
  let channels = 0
  if (next > image.bytes.length) {
    return false
  }
  for (let zone = 0; zone < zones; zone++) {
    const { offset, count } = zoneChannels(image, zone)
    if (count > 0 && offset !== next) {
      return false
    }
    next += count * RECORD_LENGTH
    channels += count
  }
  return next <= image.bytes.length && channels === readNumber(image.bytes, CHANNEL_COUNT, 2)
}

export const loadImage = (fileName: string, bytes: Uint8Array): Result<Gd88Image> => {
  const image = { fileName, bytes }
  if (bytes.length % PAGE_SIZE !== 0 || !isGd88(String.fromCharCode(...bytes.subarray(MODEL.offset, MODEL.end)))) {
    return fail('radioddity/gd88:error.notImage')
  }
  return isWhole(image) ? ok(image) : fail('radioddity/gd88:error.damaged')
}

/** A copy of the image with some bytes replaced. */
export const patchImage = (image: Gd88Image, offset: number, patch: Uint8Array): Gd88Image => {
  const bytes = image.bytes.slice()
  bytes.set(patch, offset)
  return { ...image, bytes }
}
