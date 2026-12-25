import { describe, expect, it } from 'vitest'
import { message, unknownCode } from '../../../codec/result'
import { formatMode, formatPower, formatStep } from './tables'

describe('tables', () => {
  it('formats known and unknown codes', () => {
    expect([formatPower(0), formatPower(2), formatPower(3)]).toEqual([
      message('yaesu:power.high', { watts: '50' }),
      message('yaesu:power.low', { watts: '5' }),
      unknownCode(3),
    ])
    expect(formatStep(4)).toBe('12.5 kHz')
    expect(formatStep(15)).toEqual(unknownCode(15))
    expect(formatMode(1)).toBe('AM')
    expect(formatMode(7)).toEqual(unknownCode(7))
  })
})
