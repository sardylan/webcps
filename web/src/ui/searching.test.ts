import { describe, expect, it } from 'vitest'
import type { Brand, Device } from '../devices'
import { searchDevices, suggestions } from './searching'

const acme: Brand = { id: 'acme', name: 'Acme' }
const other: Brand = { id: 'other', name: 'Other' }
const radio = (brand: Brand, name: string): Device => ({
  id: name.toLowerCase(),
  brand,
  name,
  kind: '',
  shape: 'mobile',
  status: 'ready',
  summary: '',
})
const brands = [other, acme]
const devices = [radio(other, 'AC-1'), radio(acme, 'FT-70D'), radio(acme, 'X 2')]

const found = (query: string) => searchDevices(query, devices).map((d) => d.name)
const suggested = (query: string) => suggestions(query, brands, devices)

describe('searchDevices', () => {
  it('finds the radios of a brand, or one model', () => {
    expect(found('acme')).toEqual(['FT-70D', 'X 2'])
    expect(found('Acme FT-70D')).toEqual(['FT-70D'])
  })

  it('ignores case, spaces and hyphens', () => {
    expect(found(' ft70d ')).toEqual(['FT-70D'])
    expect(found('x-2')).toEqual(['X 2'])
  })

  it('finds everything with no query, and nothing for an unknown one', () => {
    expect(found(' ')).toHaveLength(3)
    expect(found('nothing-like-this')).toEqual([])
  })
})

describe('suggestions', () => {
  it('lists the brands before the radios', () => {
    expect(suggested('ac')).toEqual(['Acme', 'Other AC-1', 'Acme FT-70D', 'Acme X 2'])
  })

  it('suggests only radios when no brand matches, and nothing with no query', () => {
    expect(suggested('ft70')).toEqual(['Acme FT-70D'])
    expect(suggested('')).toEqual([])
    expect(suggested(' - ')).toEqual([])
  })
})
