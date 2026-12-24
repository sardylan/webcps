import { describe, expect, it } from 'vitest'
import { loadImage } from '../codec/ftm100d/image'
import { fullBackup } from '../codec/ftm100d/sample.test-helper'
import { ftm100d } from './ftm100d/model'
import { enabledCount, filterChannels, type Filters } from './listing'

const image = (() => {
  const r = loadImage('CLNFTM100D.dat', fullBackup())
  if (!r.ok) throw new Error(r.error)
  return r.value
})()
const channels = ftm100d.channels(image)

const filters = (change: Partial<Filters>): Filters => ({ tab: 'B', show: 'enabled', search: '', ...change })
const filter = (f: Filters, changed?: ReadonlySet<number>, list = channels) =>
  filterChannels(list, f, ftm100d.tabOf, ftm100d.slotLabel, changed)

describe('filterChannels', () => {
  it('shows the enabled channels or all slots of one tab', () => {
    expect(filter(filters({ tab: 'A' }))).toHaveLength(1)
    expect(filter(filters({ tab: 'B' }))).toHaveLength(10)
    expect(filter(filters({ tab: 'A', show: 'all' }))).toHaveLength(518)
    expect(filter(filters({ tab: 'B', show: 'all' }))[0]?.slot).toBe(518)
  })

  it('keeps changed channels in view when they are disabled', () => {
    const disabled = channels.map((c) => (c.slot === 518 ? { ...c, used: false } : c))
    expect(filter(filters({}), undefined, disabled)).toHaveLength(9)
    expect(filter(filters({}), new Set([518]), disabled)).toHaveLength(10)
  })

  it('searches names, frequencies and slot labels within the tab', () => {
    const search = (s: string, tab = 'B') => filter(filters({ tab, show: 'all', search: s }))
    expect(search('sat-1').map((c) => c.name)).toEqual(['SAT-1  1', 'SAT-1  2', 'SAT-1  3', 'SAT-1  4', 'SAT-1  5'])
    expect(search('145.62').map((c) => c.name)).toEqual(['RPT 1', 'RPT 2'])
    expect(search('B-1').map((c) => c.slot)).toEqual([518])
    expect(search('B-1', 'A')).toEqual([])
    expect(search('nothing-like-this')).toEqual([])
  })
})

describe('enabledCount', () => {
  it('counts the enabled channels of each tab', () => {
    expect(enabledCount(channels, 'A', ftm100d.tabOf)).toBe(1)
    expect(enabledCount(channels, 'B', ftm100d.tabOf)).toBe(10)
  })
})
