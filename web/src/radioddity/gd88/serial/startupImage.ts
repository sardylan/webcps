// The GD-88's startup image through its cable (areas.ts). Other things follow it in the radio's memory.
//
// It is read in any mode, but written only in update mode: otherwise the radio takes one page and stops. Both were
// seen on a radio (firmware EOPSAB.021, loader V1.08BZSR). The loader does not name the model, so the picture in the
// radio is looked at first: it must be of the kind and size of the one to write. This also stops a write to the other
// half of the radio (IAP_B), whose loader answers the same but has nothing there.

import { fail, type Result } from '../../../codec/result'
import { LinkError, type Link } from '../../../serial/link'
import { HEADER, SPACE } from '../codec/startupImage'
import { isGd88, PAGE_SIZE } from '../codec/image'
import { isLoader, receiveArea, sendArea } from './areas'

const ADDRESS = 0x80040000
/** Between a transfer and the next request, as it was checked. */
const PAUSE_MS = 3_000

export const receiveStartupImage = (link: Link, onProgress: (received: number, total: number) => void): Promise<Result<Uint8Array>> =>
  receiveArea(link, ADDRESS, SPACE / PAGE_SIZE, onProgress, undefined, (answer) => isGd88(answer) || isLoader(answer))

export const sendStartupImage = async (link: Link, bytes: Uint8Array, onProgress: (sent: number, total: number) => void): Promise<Result<void>> => {
  const there = await receiveArea(link, ADDRESS, 1, () => undefined, undefined, isLoader)
  if (!there.ok) {
    return there.error.key === 'radioddity/gd88:error.notRadio' ? fail('radioddity/gd88:startup.notUpdateMode') : there
  }
  if (!there.value.subarray(0, HEADER).every((byte, i) => byte === bytes[i])) {
    return fail('radioddity/gd88:startup.otherPicture')
  }
  try {
    // Nothing comes: this only waits.
    await link.read(1, PAUSE_MS)
  } catch (e) {
    if (!(e instanceof LinkError && e.kind === 'timeout')) {
      return fail('error.closed')
    }
  }
  return sendArea(link, ADDRESS, bytes, null, onProgress)
}
