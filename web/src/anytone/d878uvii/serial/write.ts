// Writing the AT-D878UVII Plus's memory through its cable.
//
// The memory is in slots of 128 KB, each stored twice. The first "W" in a slot erases its spare copy, and "END" makes
// the spare copies written since "PROGRAM" the valid ones. So what is not sent again is lost, and a slot sent only in
// part must never be followed by "END". For these reasons this:
// - writes only the slots with something different, each one whole, with what this page does not know as the radio has it;
// - reads all of them, with their checksums, before the first "W", and refuses a radio that does not store them so;
// - never sends a "W" twice, and after one that is not acknowledged sends nothing more, not even "END".
//
// "W" is followed by the address, the length (always 16), the data, the sum of these, and 0x06; the answer is 0x06.
//
// Checked on a radio with firmware 4.00: a setting and the name of a channel, in two slots, and nothing else
// changed in the memory. Larger writes, and what an interrupted one leaves, are not checked yet.

import { fail, ok, type Result } from '../../../codec/result'
import { checksum, type Link } from '../../../serial/link'
import { usesTxColorCodes, withTxColorCodes } from '../codec/channel'
import { areasInUse, FIRST_AREAS } from '../codec/used'
import { bytesAt, FILE_LENGTH, HEADER_LENGTH, MAGIC, offsetOf, type Area, type D878Image } from '../codec/image'
import { inSession } from './clone'

export const SLOT_LENGTH = 0x20000
/** The radio writes its own marks at the end of a slot; whoever sends the slot leaves them blank. */
const MARKS_LENGTH = 12
/** Of the marks, in the order they are stored: a copy replaced by the other one, and one in use. */
const REPLACED = [0xaa, 0xaa, 0x55, 0x55]
const IN_USE = [0x55, 0x55, 0xaa, 0xaa]
/** Blank pages stay as they are erased, unless the radio has something there. */
const PAGE_LENGTH = 0x800
export const WRITE_LENGTH = 16

export const writeRequest = (address: number, data: Uint8Array): Uint8Array => {
  const request = new Uint8Array(6 + WRITE_LENGTH + 2)
  request[0] = 0x57
  new DataView(request.buffer).setUint32(1, address)
  request[5] = WRITE_LENGTH
  request.set(data, 6)
  request[6 + WRITE_LENGTH] = checksum(request.subarray(1, 6 + WRITE_LENGTH))
  request[7 + WRITE_LENGTH] = 0x06
  return request
}

/** The tables that end where they are blank: always sent to the end, so that no old entry is left after the last one. */
const WHOLE_TABLES: readonly Area[] = [
  [0x2600000, 0x9c50],
  [0x4800000, 80_000],
]

const slotOf = (address: number): number => address - (address % SLOT_LENGTH)
const isBlank = (bytes: Uint8Array): boolean => bytes.every((byte) => byte === 0xff)
const isSame = (a: Uint8Array, b: ArrayLike<number>): boolean => a.every((byte, i) => byte === b[i])

/** Makes the radio's memory the one of the image, writing only what differs. */
export const sendImage = (link: Link, image: D878Image, onProgress: (done: number, total: number) => void): Promise<Result<void>> => {
  const progress = { received: 0, total: 0 }
  const advance = (bytes: number): void => {
    progress.received += bytes
    onProgress(progress.received, progress.total)
  }
  return inSession(link, progress, async (read, identity, write) => {
    if (!isSame(identity, image.bytes.subarray(MAGIC.length, HEADER_LENGTH))) {
      return fail('anytone/d878uvii:error.otherRadio')
    }
    const radio: D878Image = { fileName: '', bytes: new Uint8Array(FILE_LENGTH).fill(0xff) }
    const readAreas = async (areas: readonly Area[]): Promise<boolean> => {
      progress.total += areas.reduce((sum, [, length]) => sum + length, 0)
      for (const [address, length] of areas) {
        const whole = await read(address, length, (block, at) => {
          radio.bytes.set(block, offsetOf(at, block.length))
          advance(block.length)
        })
        if (!whole) return false
      }
      return true
    }
    if (!(await readAreas([...FIRST_AREAS, ...WHOLE_TABLES]))) {
      return fail('anytone/d878uvii:error.checksumBeforeWriting')
    }
    // Also what only the radio has in use: it is gone from the image, and is blank there.
    const areas = [...areasInUse(image), ...areasInUse(radio)]
    if (!(await readAreas(areas))) {
      return fail('anytone/d878uvii:error.checksumBeforeWriting')
    }

    // One saved from an older firmware, in a radio whose channels also have a color code for transmitting.
    const next = usesTxColorCodes(radio) ? withTxColorCodes(image) : image
    const wanted = [...FIRST_AREAS, ...WHOLE_TABLES, ...areas]
    const different = wanted.filter(([address, length]) => !isSame(bytesAt(next, address, length), bytesAt(radio, address, length)))
    const slots = [...new Set(different.map(([address]) => slotOf(address)))].sort((a, b) => a - b)

    const pages: { address: number; data: Uint8Array }[] = []
    progress.total += slots.length * SLOT_LENGTH
    for (const slot of slots) {
      const old = new Uint8Array(SLOT_LENGTH)
      const intact = await read(slot, SLOT_LENGTH, (block, at) => {
        old.set(block, at - slot)
        advance(block.length)
      })
      if (!intact) {
        return fail('anytone/d878uvii:error.checksumBeforeWriting')
      }
      if (!isSame(old.subarray(-4), IN_USE) || isSame(old.subarray(-8, -4), REPLACED)) {
        return fail('anytone/d878uvii:error.unknownMemory')
      }
      old.fill(0xff, SLOT_LENGTH - MARKS_LENGTH)
      const whole = old.slice()
      for (const [address, length] of wanted) {
        if (slotOf(address) === slot) whole.set(bytesAt(next, address, length), address - slot)
      }
      for (let at = 0; at < SLOT_LENGTH; at += PAGE_LENGTH) {
        const data = whole.subarray(at, at + PAGE_LENGTH)
        if (!isBlank(data) || !isBlank(old.subarray(at, at + PAGE_LENGTH))) pages.push({ address: slot + at, data })
      }
    }

    progress.total += pages.length * PAGE_LENGTH
    advance(0)
    for (const { address, data } of pages) {
      for (let at = 0; at < PAGE_LENGTH; at += WRITE_LENGTH) {
        if (!(await write(writeRequest(address + at, data.subarray(at, at + WRITE_LENGTH))))) {
          return fail('anytone/d878uvii:guide.writeStopped')
        }
      }
      advance(PAGE_LENGTH)
    }
    return ok(undefined)
  })
}
