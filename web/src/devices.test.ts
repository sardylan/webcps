import { describe, expect, it } from 'vitest'
import { DEVICES, deviceById } from './devices'

describe('devices', () => {
  it('lists each radio once', () => {
    expect(new Set(DEVICES.map((d) => d.id)).size).toBe(DEVICES.length)
  })

  it('finds a radio by its id, and nothing for anything else', () => {
    expect(deviceById('ftm100d')?.name).toBe('FTM-100D')
    expect(deviceById('ft70d')?.name).toBe('FT-70D')
    expect(deviceById('ft-1')).toBeUndefined()
    expect(deviceById(42)).toBeUndefined()
  })
})
