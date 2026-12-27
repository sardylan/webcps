import { describe, expect, it } from 'vitest'
import { renumbered } from './arrange'
import { isChanged, readChannel, writeChannel } from './channel'
import { loadImage, type Gd88Image } from './image'
import { orderLists, removeLists, restoreLists } from './listOrder'
import { listsChanged, readList, readListNames, RX_GROUPS, SCAN_LISTS, writeList } from './lists'
import { sampleBytes } from './sample.test-helper'

const value = <T>(r: { ok: true; value: T } | { ok: false }): T => {
  if (!r.ok) throw new Error('failed')
  return r.value
}
/** Groups in places 2 and 5, and none between; the channel 1-2 has the one in 2. */
const loaded = ((): Gd88Image =>
  ({ ...value(writeList(value(loadImage('radio.bin', sampleBytes())), RX_GROUPS, 5, { name: 'Group five', members: [2] })) }))()
const groupOf = (image: Gd88Image): string | undefined => readListNames(image, RX_GROUPS).get(readChannel(image, 0, 1).rxGroup)
const image = orderLists(loaded, RX_GROUPS, [2, 5], [5, 2])

describe('the order of the lists', () => {
  it('changes the places in use, and channels keep their list', () => {
    expect([...readListNames(image, RX_GROUPS)]).toEqual([[2, 'Group five'], [5, 'Group two']])
    expect(readChannel(image, 0, 1).rxGroup).toBe(5)
    const source = renumbered(loaded, image)
    expect(isChanged(source, image, 0, 1)).toBe(false)
    expect(listsChanged(source, image, RX_GROUPS)).toBe(true)
    expect(listsChanged(source, image, SCAN_LISTS)).toBe(false)
  })

  it('is as loaded once moved back or restored', () => {
    expect(orderLists(image, RX_GROUPS, [2, 5], [5, 2]).bytes).toEqual(loaded.bytes)
    expect(restoreLists(image, renumbered(loaded, image), RX_GROUPS).bytes).toEqual(loaded.bytes)
  })

  it('removes lists, also from the channels', () => {
    const fewer = removeLists(image, RX_GROUPS, [5])
    expect([...readListNames(fewer, RX_GROUPS)]).toEqual([[2, 'Group five']])
    expect(readChannel(fewer, 0, 1).rxGroup).toBe(0)
    const back = restoreLists(fewer, renumbered(loaded, fewer), RX_GROUPS)
    expect(readList(back, RX_GROUPS, 2).name).toBe('Group two')
    // The channel does not get it back: that is a change of the channel, which can be reverted.
    expect(isChanged(renumbered(loaded, back), back, 0, 1)).toBe(true)
  })

  it('does not take a new list for the one that was in its place', () => {
    const added = value(writeList(removeLists(loaded, RX_GROUPS, [2]), RX_GROUPS, 2, { name: 'New', members: [] }))
    expect(isChanged(renumbered(loaded, added), added, 0, 1)).toBe(false)
    const used = value(writeChannel(added, 0, 1, { ...readChannel(added, 0, 1), rxGroup: 2 }))
    expect(groupOf(used)).toBe('New')
    expect(groupOf(restoreLists(used, renumbered(loaded, used), RX_GROUPS))).toBeUndefined()
  })
})
