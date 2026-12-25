import { describe, expect, it } from 'vitest'
import { formatMode, formatPower, formatStep } from './tables'

describe('tables', () => {
  it('formats known and unknown codes', () => {
    expect([formatPower(0), formatPower(2), formatPower(3)]).toEqual(['High 50 W', 'Low 5 W', 'code 3'])
    expect(formatStep(4)).toBe('12.5 kHz')
    expect(formatStep(15)).toBe('code 15')
    expect(formatMode(1)).toBe('AM')
    expect(formatMode(7)).toBe('code 7')
  })
})
