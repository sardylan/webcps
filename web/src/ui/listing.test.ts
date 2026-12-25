import { describe, expect, it } from 'vitest'
import { enabledCount, filterChannels, type Filters } from './listing'
import type { ChannelView } from './model'

/** A radio made up for the test: slots 0-4 on tab A, 5-9 on tab B, labelled A-1…B-5. */
const tabOf = (slot: number) => (slot < 5 ? 'A' : 'B')
const slotLabel = (slot: number) => `${tabOf(slot)}-${(slot % 5) + 1}`
const channel = (slot: number, name = '', rxHz = 0): ChannelView => ({
  slot,
  used: name !== '',
  name,
  rxHz,
  shift: '',
  squelch: '',
  power: '',
  skip: '',
  step: '',
  mode: '',
})
const channels = [
  channel(0, 'CALL', 145_500_000),
  ...[1, 2, 3, 4].map((slot) => channel(slot)),
  channel(5, 'RPT 1', 145_625_000),
  channel(6, 'RPT 2', 145_620_000),
  channel(7, 'SAT-1', 437_800_000),
  channel(8),
  channel(9),
]

const filters = (change: Partial<Filters>): Filters => ({ tab: 'B', show: 'enabled', search: '', ...change })
const slots = (f: Filters, changed?: ReadonlySet<number>, list = channels) =>
  filterChannels(list, f, tabOf, slotLabel, changed).map((c) => c.slot)

describe('filterChannels', () => {
  it('shows the enabled channels or all slots of one tab', () => {
    expect(slots(filters({ tab: 'A' }))).toEqual([0])
    expect(slots(filters({ tab: 'B' }))).toEqual([5, 6, 7])
    expect(slots(filters({ tab: 'A', show: 'all' }))).toEqual([0, 1, 2, 3, 4])
    expect(slots(filters({ tab: 'B', show: 'all' }))).toEqual([5, 6, 7, 8, 9])
  })

  it('keeps changed channels in view when they are disabled', () => {
    const disabled = channels.map((c) => (c.slot === 5 ? { ...c, used: false } : c))
    expect(slots(filters({}), undefined, disabled)).toEqual([6, 7])
    expect(slots(filters({}), new Set([5]), disabled)).toEqual([5, 6, 7])
  })

  it('searches names, frequencies and slot labels within the tab', () => {
    const search = (s: string, tab = 'B') => slots(filters({ tab, show: 'all', search: s }))
    expect(search('sat-1')).toEqual([7])
    expect(search('145.62')).toEqual([5, 6])
    expect(search('B-1')).toEqual([5])
    expect(search('B-1', 'A')).toEqual([])
    expect(search('nothing-like-this')).toEqual([])
  })
})

describe('enabledCount', () => {
  it('counts the enabled channels of each tab', () => {
    expect(enabledCount(channels, 'A', tabOf)).toBe(1)
    expect(enabledCount(channels, 'B', tabOf)).toBe(3)
  })
})
