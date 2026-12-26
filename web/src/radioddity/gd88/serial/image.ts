// Writing the GD-88's image, the memory that clone.ts reads, through its cable (areas.ts). RT73-utils (M0DMP)
// writes a radio of the same family with the same request.

import type { Result } from '../../../codec/result'
import type { Link } from '../../../serial/link'
import { MAX_PAGES, PAGE_SIZE } from '../codec/image'
import { sendArea } from './areas'

const ADDRESS = 0x003c0000

/** Writes the whole image in place of the radio's. */
export const sendImage = async (link: Link, bytes: Uint8Array, onProgress: (sent: number, total: number) => void): Promise<Result<void>> => {
  if (bytes.length % PAGE_SIZE !== 0 || bytes.length > MAX_PAGES * PAGE_SIZE) {
    throw new RangeError(`an image of ${bytes.length} bytes`)
  }
  return sendArea(link, ADDRESS, bytes, [], onProgress)
}
