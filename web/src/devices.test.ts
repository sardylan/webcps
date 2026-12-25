import { describe, expect, it } from 'vitest'
import { BRANDS, DEVICES, deviceById } from './devices'

describe('devices', () => {
  it('lists each radio once', () => {
    expect(new Set(DEVICES.map((d) => d.id)).size).toBe(DEVICES.length)
  })

  it('lists the radios of known brands', () => {
    expect(new Set(BRANDS.map((b) => b.id)).size).toBe(BRANDS.length)
    expect(DEVICES.every((d) => BRANDS.includes(d.brand))).toBe(true)
  })

  it('finds a radio by its id, and nothing for anything else', () => {
    expect(deviceById('ftm100d')?.name).toBe('FTM-100D')
    expect(deviceById('ft70d')?.name).toBe('FT-70D')
    expect(deviceById('gd88')?.name).toBe('GD-88')
    expect(deviceById('ft-1')).toBeUndefined()
    expect(deviceById(42)).toBeUndefined()
  })
})
