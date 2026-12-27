import { describe, expect, it } from 'vitest'
import { orderMoved } from './picking'

describe('moving rows together', () => {
  it('moves one to the place it is dropped on', () => {
    expect(orderMoved(4, new Set([0]), 0, 3)).toEqual([1, 2, 3, 0])
    expect(orderMoved(4, new Set([3]), 3, 0)).toEqual([3, 0, 1, 2])
    expect(orderMoved(4, new Set([1]), 1, 2)).toEqual([0, 2, 1, 3])
  })

  it('puts the ticked ones together, in their order', () => {
    expect(orderMoved(6, new Set([0, 2]), 0, 4)).toEqual([1, 3, 4, 0, 2, 5])
    expect(orderMoved(6, new Set([3, 5]), 5, 1)).toEqual([0, 3, 5, 1, 2, 4])
  })

  it('changes nothing when dropped on one of them', () => {
    expect(orderMoved(4, new Set([0, 2]), 0, 2)).toEqual([0, 1, 2, 3])
  })
})
