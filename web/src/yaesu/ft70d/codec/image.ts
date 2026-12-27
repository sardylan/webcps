// An FT-70D memory image (doc/analysis/FT70D/ft70d-format.md): the radio's 65,216-byte
// clone buffer. Offsets everywhere in this folder are offsets
// in this buffer.
//
// It is loaded from three kinds of file, and saved as either of the first two:
// - an image as the radio sends it (`.img`, also CHIRP's format): the 10-byte identification
//   frame, the buffer, and the 8-bit sum of both; anything after it (CHIRP's metadata) is kept;
// - a `.ft70d` document: serialized data (MS-NRBF) holding the buffer as one byte
//   array, with PC-only comments around it; saving a document opened from disk changes only the
//   array, any other is saved with no comments;
// - the bare buffer (65,216 bytes).

import { fail, message, ok, type Message, type Result } from '../../../codec/result'

export const BUFFER_SIZE = 65_216

/** Model code at the start of the identification frame. */
export const MODEL_CODE = 'AH51G'
export const ID_LENGTH = 10

/** Two band blocks, each with a backup copy and an 8-bit sum in its last byte. */
const SUMMED_BLOCKS: readonly { offset: number; length: number }[] = [
  { offset: 1472, length: 64 },
  { offset: 1536, length: 64 },
  { offset: 1600, length: 128 },
  { offset: 1728, length: 128 },
]

export type Container =
  | { kind: 'image'; trailer: Uint8Array }
  | { kind: 'document'; file: Uint8Array; offset: number }
  | { kind: 'buffer' }

export interface Ft70Image {
  fileName: string
  /** The 65,216-byte clone buffer. */
  bytes: Uint8Array
  /**
   * The radio's identification frame (model code, CPU type, country, expansion), needed to write
   * to the radio. A `.ft70d` file may hold it at the start of its buffer; null for a file that
   * does not hold it.
   */
  id: Uint8Array | null
  /** True when `id` is not the file's own but the one of the last radio read (set by the editor). */
  idFromLastRadio?: boolean
  container: Container
}

const sum = (bytes: Uint8Array): number => bytes.reduce((s, b) => s + b, 0) & 0xff

/** The check byte the radio sends after the buffer: sum of the identification and the buffer. */
export const transferChecksum = (id: Uint8Array, buffer: Uint8Array): number => (sum(id) + sum(buffer)) & 0xff

export const hasModelCode = (bytes: Uint8Array): boolean => [...MODEL_CODE].every((c, i) => bytes[i] === c.charCodeAt(0))

/** True for an identification frame: the model code, expansion bytes 0 or 1. */
export const isIdentification = (bytes: Uint8Array): boolean =>
  bytes.length === ID_LENGTH && hasModelCode(bytes) && (bytes[8] ?? 2) <= 1 && (bytes[9] ?? 2) <= 1

const CPU_TYPES = ['USA', 'JPN', 'EXP', 'CHN']
const COUNTRY_TYPES = ['F', 'A', 'B', 'C', 'D', 'H', 'FREE', 'HAM']

/** The identification in words (ft70d-format.md, Cable protocol): CPU type and country, then the bytes. */
export const formatIdentification = (id: Uint8Array): Message =>
  message('yaesu/ft70d:file.identification', {
    cpu: CPU_TYPES[id[5] ?? 0] ?? `CPU ${id[5]}`,
    country: COUNTRY_TYPES[id[7] ?? 0] ?? String(id[7]),
    bytes: Array.from(id.subarray(5), (b) => b.toString(16).padStart(2, '0')).join(' '),
  })

export const sameIdentification = (a: Uint8Array, b: Uint8Array): boolean => a.length === b.length && a.every((x, i) => x === b[i])

/** True when the blocks the radio sums hold their sums: the buffer is an FT-70D's. */
export const blockSumsMatch = (buffer: Uint8Array): boolean =>
  SUMMED_BLOCKS.every(({ offset, length }) => sum(buffer.subarray(offset, offset + length - 1)) === buffer[offset + length - 1])

/**
 * Where a `.ft70d` document holds a byte array of the buffer's size: record 15
 * (ArraySinglePrimitive), object id, length 65,216 (C0 FE 00 00), primitive type 2 (byte).
 */
const bufferArrayOffsets = (file: Uint8Array): number[] => {
  const found: number[] = []
  for (let i = 0; i + 10 + BUFFER_SIZE <= file.length; i++) {
    if (file[i] === 0x0f && file[i + 5] === 0xc0 && file[i + 6] === 0xfe && file[i + 7] === 0 && file[i + 8] === 0 && file[i + 9] === 0x02) {
      found.push(i + 10)
    }
  }
  return found
}

const NOT_FT70D = 'yaesu/ft70d:error.notImage'

/** Checks a file read from disk and wraps it as an image. */
export const loadImage = (fileName: string, bytes: Uint8Array): Result<Ft70Image> => {
  if (hasModelCode(bytes) && bytes.length >= ID_LENGTH + BUFFER_SIZE + 1) {
    const id = bytes.slice(0, ID_LENGTH)
    const buffer = bytes.slice(ID_LENGTH, ID_LENGTH + BUFFER_SIZE)
    if (bytes[ID_LENGTH + BUFFER_SIZE] !== transferChecksum(id, buffer)) {
      return fail('yaesu/ft70d:error.damaged')
    }
    return ok({ fileName, bytes: buffer, id, container: { kind: 'image', trailer: bytes.slice(ID_LENGTH + BUFFER_SIZE + 1) } })
  }
  if (bytes.length === BUFFER_SIZE) {
    return blockSumsMatch(bytes) ? ok({ fileName, bytes: bytes.slice(), id: null, container: { kind: 'buffer' } }) : fail(NOT_FT70D)
  }
  const offsets = bufferArrayOffsets(bytes)
  const [offset] = offsets
  if (offsets.length === 1 && offset !== undefined) {
    const buffer = bytes.slice(offset, offset + BUFFER_SIZE)
    if (blockSumsMatch(buffer)) {
      // The identification may be at the start of the buffer, where the radio sends 0xFF.
      const kept = buffer.subarray(0, ID_LENGTH)
      const id = isIdentification(kept) ? kept.slice() : null
      return ok({ fileName, bytes: buffer, id, container: { kind: 'document', file: bytes.slice(), offset } })
    }
  }
  return fail(NOT_FT70D)
}

/** Wraps what the radio sent: the identification frame and the buffer, already checked. */
export const imageFromRadio = (fileName: string, id: Uint8Array, buffer: Uint8Array): Ft70Image => ({
  fileName,
  bytes: buffer.slice(),
  id: id.slice(),
  container: { kind: 'image', trailer: new Uint8Array(0) },
})

/**
 * The image as the radio sends it (`.img`): identification, buffer, check byte, then what
 * followed it in the file opened. Null without an identification.
 */
export const imgFile = (image: Ft70Image): Uint8Array | null => {
  const { id, container } = image
  if (id === null) {
    return null
  }
  const trailer = container.kind === 'image' ? container.trailer : new Uint8Array(0)
  const out = new Uint8Array(ID_LENGTH + BUFFER_SIZE + 1 + trailer.length)
  out.set(id)
  out.set(image.bytes, ID_LENGTH)
  out[ID_LENGTH + BUFFER_SIZE] = transferChecksum(id, image.bytes)
  out.set(trailer, ID_LENGTH + BUFFER_SIZE + 1)
  return out
}

/** The library name every `.ft70d` document carries: part of the format, it must not change. */
const DOCUMENT_LIBRARY = 'ADMS10, Version=1.0.1.0, Culture=neutral, PublicKeyToken=null'
/**
 * The names of the six comment lists that follow the buffer in a document, and their lengths.
 */
const COMMENT_LISTS: readonly [string, number][] = [
  ['NormalMemCmnt', 900],
  ['SkipMemCmnt', 99],
  ['PmsMemCmnt', 100],
  ['HomeMemCmnt', 11],
  ['VfoMemCmnt', 11],
  ['WxMemCmnt', 10],
]

/**
 * A new `.ft70d` document (MS-NRBF) holding the buffer and no comments.
 */
const newDocument = (buffer: Uint8Array): Uint8Array => {
  const out: number[] = []
  const int32 = (n: number) => out.push(n & 0xff, (n >> 8) & 0xff, (n >> 16) & 0xff, (n >>> 24) & 0xff)
  const text = (t: string) => {
    // Length as 7-bit groups, then the characters (ASCII here).
    for (let n = t.length; ; n >>= 7) {
      out.push(n > 0x7f ? (n & 0x7f) | 0x80 : n)
      if (n <= 0x7f) break
    }
    out.push(...[...t].map((c) => c.charCodeAt(0)))
  }
  out.push(0x00) // SerializationHeader: root object 1, header -1, version 1.0
  int32(1)
  int32(-1)
  int32(1)
  int32(0)
  out.push(0x0c) // BinaryLibrary 2
  int32(2)
  text(DOCUMENT_LIBRARY)
  out.push(0x05) // ClassWithMembersAndTypes: object 1, the document, 7 members
  int32(1)
  text('ADMS10.FObject')
  int32(1 + COMMENT_LISTS.length)
  text('buffer')
  COMMENT_LISTS.forEach(([name]) => text(name))
  out.push(0x07, ...COMMENT_LISTS.map(() => 0x06)) // byte[], then string[]
  out.push(0x02) // the primitive type of byte[]: Byte
  int32(2) // library
  for (let ref = 3; ref < 4 + COMMENT_LISTS.length; ref++) {
    out.push(0x09) // MemberReference
    int32(ref)
  }
  out.push(0x0f) // ArraySinglePrimitive 3: the buffer
  int32(3)
  int32(BUFFER_SIZE)
  out.push(0x02)
  const head = out.length
  COMMENT_LISTS.forEach(([, length], i) => {
    out.push(0x11) // ArraySingleString, all null
    int32(4 + i)
    int32(length)
    if (length > 0xff) {
      out.push(0x0e) // ObjectNullMultiple
      int32(length)
    } else {
      out.push(0x0d, length) // ObjectNullMultiple256
    }
  })
  out.push(0x0b) // MessageEnd
  const file = new Uint8Array(out.length + BUFFER_SIZE)
  file.set(out.slice(0, head))
  file.set(buffer, head)
  file.set(out.slice(head), head + BUFFER_SIZE)
  return file
}

/**
 * The image as a `.ft70d` document. The identification, when known, is kept at the
 * start of the buffer, if nothing else is there.
 */
export const ft70dFile = (image: Ft70Image): Uint8Array => {
  const buffer = image.bytes.slice()
  if (image.id !== null && buffer.subarray(0, ID_LENGTH).every((b) => b === 0xff)) {
    buffer.set(image.id)
  }
  if (image.container.kind === 'document') {
    const file = image.container.file.slice()
    file.set(buffer, image.container.offset)
    return file
  }
  return newDocument(buffer)
}

/** Returns a copy of the image with some bytes replaced. */
export const patchImage = (image: Ft70Image, patches: readonly { offset: number; bytes: Uint8Array }[]): Ft70Image => {
  const bytes = image.bytes.slice()
  patches.forEach((p) => bytes.set(p.bytes, p.offset))
  return { ...image, bytes }
}

/** Makes the sums of the summed blocks again, after a change in them. */
export const resumBlocks = (image: Ft70Image): Ft70Image =>
  patchImage(
    image,
    SUMMED_BLOCKS.map(({ offset, length }) => ({
      offset: offset + length - 1,
      bytes: Uint8Array.of(sum(image.bytes.subarray(offset, offset + length - 1))),
    })),
  )
