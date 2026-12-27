// Moves and removes the channels of the FT-70D as a whole. Two things refer to a memory by its number, counted
// from 0, and follow it: the lists of the memory banks and the priority channel. The layout of both was compared
// with an image read from a radio.

import { checkOrder } from '../../../codec/order'
import { emptySlot, isChanged, listOf, LISTS, restoreChannel, slotPatches } from './channel'
import { patchImage, resumBlocks, type Ft70Image } from './image'

const BANK_LISTS = { offset: 5_440, length: 24 * 100 * 2 }
/** The number is in the low bits; the others tell the radio's own preset channels, which are not memories. */
const MEMORY_BITS = 0x7ff
const NO_MEMBER = 0xffff
/** The priority channel and its backup copy, in blocks that hold their own sum. */
const PRIORITY = [1_474, 1_538] as const

type Patch = { offset: number; bytes: Uint8Array }

const number = (image: Ft70Image, offset: number): number => ((image.bytes[offset] ?? 0) << 8) | (image.bytes[offset + 1] ?? 0)

/** Changes the memories that banks and the priority channel refer to. */
const renumber = (image: Ft70Image, numbers: ReadonlyMap<number, number>): Ft70Image => {
  const places = [...Array.from({ length: BANK_LISTS.length / 2 }, (_, i) => BANK_LISTS.offset + i * 2), ...PRIORITY]
  const patches = places.flatMap((offset): Patch[] => {
    const old = number(image, offset)
    const next = old === NO_MEMBER || old > MEMORY_BITS ? undefined : numbers.get(old)
    return next === undefined || next === old ? [] : [{ offset, bytes: Uint8Array.of(next >> 8, next & 0xff) }]
  })
  return patches.length === 0 ? image : resumBlocks(patchImage(image, patches))
}

/** Puts in each of `slots` the channel that is in the same place of `from`: the same slots of a list, in another order. */
export const orderChannels = (image: Ft70Image, slots: readonly number[], from: readonly number[]): Ft70Image => {
  checkOrder(slots, from)
  const moved = patchImage(image, slots.flatMap((slot, i) => (from[i] === slot ? [] : slotPatches(image, from[i] ?? slot, slot))))
  // The memories are the first list: their slots are their numbers.
  const numbers = new Map(slots.flatMap((slot, i): [number, number][] => (listOf(slot) === 'memory' ? [[from[i] ?? slot, slot]] : [])))
  return renumber(moved, numbers)
}

/**
 * Leaves the slots as ones never used. The banks keep listing a memory that was removed, as in the images of the
 * radio itself.
 */
export const removeChannels = (image: Ft70Image, slots: readonly number[]): Ft70Image => patchImage(image, slots.flatMap(emptySlot))

/** Puts back every channel of a list, with the banks and the priority channel when they are the memories. */
export const restoreChannels = (image: Ft70Image, source: Ft70Image, slots: readonly number[]): Ft70Image => {
  const next = slots.filter((slot) => isChanged(source, image, slot)).reduce((done, slot) => restoreChannel(done, source, slot), image)
  const { offset, length } = BANK_LISTS
  return slots.some((slot) => listOf(slot) === 'memory')
    ? resumBlocks(
        patchImage(next, [
          { offset, bytes: source.bytes.slice(offset, offset + length) },
          ...PRIORITY.map((at) => ({ offset: at, bytes: source.bytes.slice(at, at + 2) })),
        ]),
      )
    : next
}

/** Home channels stay where they are: there is one for each band. */
export const groupOf = (slot: number): string | null => (LISTS.find(({ id }) => id === listOf(slot))?.directory === null ? null : listOf(slot))
