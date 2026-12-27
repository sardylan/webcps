import { describe, expect, it } from 'vitest'
import { groupOf, orderChannels, removeChannels, restoreChannels } from './arrange'
import { isChanged, LISTS, readChannel, restoreChannel, SLOT_COUNT } from './channel'
import { blockSumsMatch, loadImage, patchImage, resumBlocks, type Ft70Image } from './image'
import { sampleBuffer } from './sample.test-helper'

const BANK = 5_440
/** Memories 1 and 2 in use; bank 1 lists 2, 1 and a preset channel, and memory 2 is the priority channel. */
const loaded = ((): Ft70Image => {
  const r = loadImage('radio.dat', sampleBuffer())
  if (!r.ok) throw new Error(r.error.key)
  return resumBlocks(
    patchImage(r.value, [
      { offset: BANK, bytes: Uint8Array.of(0, 1, 0, 0, 0x08, 1, 0xff, 0xff) },
      ...[1_474, 1_538].map((offset) => ({ offset, bytes: Uint8Array.of(0, 1) })),
    ]),
  )
})()
const refs = (image: Ft70Image) => [...image.bytes.subarray(BANK, BANK + 8), ...image.bytes.subarray(1_474, 1_476), ...image.bytes.subarray(1_538, 1_540)]

describe('arranging the FT-70D channels', () => {
  const swapped = orderChannels(loaded, [0, 1, 2], [2, 0, 1])

  it('moves memories whole, and the banks and the priority channel follow', () => {
    expect(readChannel(swapped, 2)).toEqual({ ...readChannel(loaded, 1), slot: 2 })
    expect(readChannel(swapped, 1).record).toEqual(readChannel(loaded, 0).record)
    expect([0, 1, 2].map((slot) => readChannel(swapped, slot).used)).toEqual([false, true, true])
    expect(refs(swapped)).toEqual([0, 2, 0, 1, 0x08, 1, 0xff, 0xff, 0, 2, 0, 2])
    expect(blockSumsMatch(swapped.bytes)).toBe(true)
  })

  it('is as loaded once moved back, or restored', () => {
    expect(orderChannels(swapped, [0, 1, 2], [1, 2, 0]).bytes).toEqual(loaded.bytes)
    expect(restoreChannels(swapped, loaded, [0, 1, 2]).bytes).toEqual(loaded.bytes)
  })

  it('moves the other lists without touching what refers to memories', () => {
    const image = orderChannels(loaded, [900, 901], [901, 900])
    expect(readChannel(image, 901).record).toEqual(readChannel(loaded, 900).record)
    expect(refs(image)).toEqual(refs(loaded))
  })

  it('leaves removed channels as ones never used', () => {
    const image = removeChannels(loaded, [1, 900])
    expect(readChannel(image, 1)).toEqual({ ...readChannel(loaded, 5), slot: 1 })
    expect(isChanged(loaded, image, 0)).toBe(false)
    expect(restoreChannel(restoreChannel(image, loaded, 1), loaded, 900).bytes).toEqual(loaded.bytes)
  })

  it('keeps the home channels, and has every channel once', () => {
    const home = SLOT_COUNT - 1
    expect(groupOf(home)).toBeNull()
    expect(LISTS.slice(0, 3).map(({ id }, i) => [id, groupOf([0, 900, 1_000][i] ?? 0)])).toEqual([['memory', 'memory'], ['pms', 'pms'], ['skip', 'skip']])
    expect(removeChannels(loaded, [home]).bytes).toEqual(loaded.bytes)
    expect(() => orderChannels(loaded, [0, 1], [0, 2])).toThrow(RangeError)
    expect(() => orderChannels(loaded, [0, 1], [0, 0])).toThrow(RangeError)
  })
})
