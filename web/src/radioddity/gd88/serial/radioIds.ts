// The GD-88's list of radio IDs through its cable (areas.ts). The radio does not tell how long the list
// is, so its whole space is asked for, and reading stops once its end arrives (codec/radioIds.ts). To write
// it, the request also tells the length of an entry and how many there are.

import type { ListKind } from '../../../codec/radioIds'
import type { Result } from '../../../codec/result'
import type { Link } from '../../../serial/link'
import { PAGE_SIZE } from '../codec/image'
import { ENTRY_LENGTHS, followRadioIds, MAX_RADIO_IDS } from '../codec/radioIds'
import { big, receiveArea, sendArea } from './areas'

const ADDRESS = 0x81100000
export const LIST_SPACE = MAX_RADIO_IDS * ENTRY_LENGTHS.full

export const receiveRadioIds = (link: Link, onProgress: (received: number, total: number) => void): Promise<Result<Uint8Array>> =>
  receiveArea(link, ADDRESS, LIST_SPACE / PAGE_SIZE, onProgress, followRadioIds())

/** Writes the encoded entries in place of the radio's list. */
export const sendRadioIds = async (
  link: Link,
  entries: Uint8Array,
  count: number,
  kind: ListKind,
  onProgress: (sent: number, total: number) => void,
): Promise<Result<void>> => {
  if (count > MAX_RADIO_IDS || entries.length !== count * ENTRY_LENGTHS[kind]) {
    throw new RangeError(`${count} radio IDs in ${entries.length} bytes`)
  }
  return sendArea(link, ADDRESS, entries, [0x2b, ENTRY_LENGTHS[kind], 0x2b, 0, ...big(count, 3)], onProgress)
}
