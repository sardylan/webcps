import { describe, expect, it } from 'vitest'
import { groupOf, isEmpty, orderChannels, readChannel, removeChannels, restoreChannels } from './channel'
import { loadImage } from './image'
import { fullBackup, memoryBackup, ODD_SLOT } from './sample.test-helper'

describe.each([['full', fullBackup], ['memory', memoryBackup]] as const)('arranging the channels of a %s backup', (_, backup) => {
  const r = loadImage('backup.dat', backup())
  if (!r.ok) throw new Error(r.error.key)
  const loaded = r.value

  it('moves channels whole, also the bits of unknown meaning', () => {
    const image = orderChannels(loaded, [ODD_SLOT, ODD_SLOT + 1], [ODD_SLOT + 1, ODD_SLOT])
    expect(readChannel(image, ODD_SLOT + 1)).toEqual({ ...readChannel(loaded, ODD_SLOT), slot: ODD_SLOT + 1 })
    expect(isEmpty(readChannel(image, ODD_SLOT))).toBe(true)
    expect(restoreChannels(image, loaded, [ODD_SLOT, ODD_SLOT + 1]).bytes).toEqual(loaded.bytes)
    expect(() => orderChannels(loaded, [1, 2], [1, 1])).toThrow(RangeError)
  })

  it('leaves removed channels as ones never programmed', () => {
    expect([isEmpty(readChannel(loaded, 1)), isEmpty(readChannel(loaded, 0))]).toEqual([true, false])
    const image = removeChannels(loaded, [ODD_SLOT, 1035])
    expect(readChannel(image, ODD_SLOT)).toEqual({ ...readChannel(loaded, 1), slot: ODD_SLOT })
    expect(readChannel(image, 0)).toEqual(readChannel(loaded, 0))
  })
})

it('keeps memories, PMS memories and the two sides apart', () => {
  expect([0, 499, 500, 518, 1035].map(groupOf)).toEqual(['A', 'A', 'A PMS', 'B', 'B PMS'])
})
