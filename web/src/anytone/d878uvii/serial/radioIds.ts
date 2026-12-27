// The list of radio IDs through the cable: its size first, then the entries, up to the last one.

import { fail, ok, type Result } from '../../../codec/result'
import type { Link } from '../../../serial/link'
import { BANK_LENGTH, bankStart, decodeRadioIds, followEntries, LIST_SIZE, MAX_ENTRY_LENGTH, MAX_RADIO_IDS, readCount, readLength } from '../codec/radioIds'
import { BLOCK_LENGTH, inSession } from './clone'

export const LIST_SPACE = MAX_RADIO_IDS * MAX_ENTRY_LENGTH

export const receiveRadioIds = (link: Link, onProgress: (received: number, total: number) => void): Promise<Result<Uint8Array>> => {
  const progress = { received: 0, total: 0 }
  return inSession(link, progress, async (read) => {
    const size = new Uint8Array(16)
    if (!(await read(LIST_SIZE, size.length, (block) => size.set(block)))) {
      return fail('anytone/d878uvii:error.checksum')
    }
    const count = readCount(size)
    if (count > MAX_RADIO_IDS) {
      return fail('anytone/d878uvii:error.damagedList')
    }
    if (count === 0) {
      return ok(new Uint8Array(0))
    }
    const told = readLength(size)
    const most = count * MAX_ENTRY_LENGTH
    progress.total = told > 0 && told < most ? told : most
    const list = new Uint8Array(most + BLOCK_LENGTH)
    const follow = followEntries(count)
    let ended = false
    for (let at = 0; !ended && at < most; at += BLOCK_LENGTH) {
      // Blocks do not fill a bank exactly.
      const inBank = at % BANK_LENGTH
      const length = Math.min(BLOCK_LENGTH, BANK_LENGTH - inBank)
      const whole = await read(bankStart(Math.floor(at / BANK_LENGTH)) + inBank, length, (block) => {
        const { used, ended: last } = follow(block)
        list.set(block.subarray(0, used), progress.received)
        progress.received += used
        ended = last
      })
      if (!whole) {
        return fail('anytone/d878uvii:error.checksum')
      }
      at -= BLOCK_LENGTH - length
      onProgress(progress.received, Math.max(progress.received, progress.total))
    }
    const entries = list.slice(0, progress.received)
    return ended && decodeRadioIds(entries).list.length === count ? ok(entries) : fail('anytone/d878uvii:error.damagedList')
  })
}
