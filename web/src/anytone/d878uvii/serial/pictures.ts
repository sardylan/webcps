// A picture of the radio through the cable.

import { fail, ok, type Result } from '../../../codec/result'
import type { Link } from '../../../serial/link'
import { PICTURE_LENGTH, PICTURES, type PictureId } from '../codec/pictures'
import { inSession } from './clone'

export const receivePicture = (link: Link, id: PictureId, onProgress: (received: number, total: number) => void): Promise<Result<Uint8Array>> => {
  const progress = { received: 0, total: PICTURE_LENGTH }
  return inSession(link, progress, async (read) => {
    const picture = new Uint8Array(PICTURE_LENGTH)
    const whole = await read(PICTURES[id], PICTURE_LENGTH, (block, address) => {
      picture.set(block, address - PICTURES[id])
      progress.received += block.length
      onProgress(progress.received, progress.total)
    })
    return whole ? ok(picture) : fail('anytone/d878uvii:error.checksum')
  })
}
