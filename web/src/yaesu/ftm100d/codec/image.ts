// A backup file loaded in memory (doc/analysis/FTM100D/ftm100d-dat-format.md §2, §2.1).
// The image is never changed in place: every edit makes a new one.

import { fail, ok, type Result } from '../../../codec/result'

/** Kinds of backup that hold the memory channels. */
export type ImageKind = 'full' | 'memory'

export interface Layout {
  kind: ImageKind
  sizeBytes: number
  /** Offset of the first channel record. */
  channelBase: number
  /** Offset of the first channel name. */
  nameBase: number
}

/** Full backup (CLN…): the whole image. */
const FULL: Layout = { kind: 'full', sizeBytes: 76_800, channelBase: 0x0800, nameBase: 0x48c0 }

/** Size of a full image, as a full backup holds it. */
export const FULL_SIZE_BYTES = FULL.sizeBytes

/** Memory backup (MEM…): image blocks 0x800… are stored from 0x200. */
const MEMORY: Layout = { kind: 'memory', sizeBytes: 25_600, channelBase: 0x0200, nameBase: 0x42c0 }

/** Setup backup (SYS…): no channels. */
const SETUP_SIZE_BYTES = 1_024

/** Model code at the start of every backup of this radio. */
export const MODEL_CODE = 'AH048$'

export interface RadioImage {
  fileName: string
  layout: Layout
  bytes: Uint8Array
  /** True when read over the cable: the adjustment block is missing (serial/clone.ts). */
  fromRadio?: boolean
}

const layoutForSize = (size: number): Result<Layout> =>
  size === FULL.sizeBytes
    ? ok(FULL)
    : size === MEMORY.sizeBytes
      ? ok(MEMORY)
      : size === SETUP_SIZE_BYTES
        ? fail('this is a SETUP backup (SYS…): it holds no channels. Load a full (CLN…) or MEMORY (MEM…) backup.')
        : fail(`unexpected file size ${size} bytes: not an FTM-100D backup`)

const hasModelCode = (bytes: Uint8Array): boolean =>
  [...MODEL_CODE].every((c, i) => bytes[i] === c.charCodeAt(0))

/** Checks a file read from disk and wraps it as an image. */
export const loadImage = (fileName: string, bytes: Uint8Array): Result<RadioImage> => {
  const layout = layoutForSize(bytes.length)
  if (!layout.ok) {
    return layout
  }
  if (!hasModelCode(bytes)) {
    return fail(`the file does not start with the FTM-100D model code ${MODEL_CODE}`)
  }
  return ok({ fileName, layout: layout.value, bytes: bytes.slice() })
}

/** Returns a copy of the image with some bytes replaced. */
export const patchImage = (
  image: RadioImage,
  patches: readonly { offset: number; bytes: Uint8Array }[],
): RadioImage => {
  const bytes = image.bytes.slice()
  patches.forEach((p) => bytes.set(p.bytes, p.offset))
  return { ...image, bytes }
}
