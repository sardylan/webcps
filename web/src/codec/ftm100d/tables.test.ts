import { describe, expect, it } from 'vitest'
import { CTCSS_TONES_HZ, DCS_CODES, formatDcs, formatMode, formatPower, formatStep, formatTone } from './tables'

describe('tables', () => {
  it('has the 50 standard tones', () => {
    expect(CTCSS_TONES_HZ).toHaveLength(50)
    expect(CTCSS_TONES_HZ[12]).toBe(100.0)
    expect(CTCSS_TONES_HZ[22]).toBe(141.3)
  })

  it('formats known and unknown codes', () => {
    expect(formatTone(8)).toBe('88.5 Hz')
    expect(formatTone(60)).toBe('code 60')
    expect(DCS_CODES).toHaveLength(104)
    expect(new Set(DCS_CODES).size).toBe(104)
    expect(DCS_CODES.every((c) => /^[0-7]{3}$/.test(c))).toBe(true)
    expect([formatDcs(0), formatDcs(103), formatDcs(104)]).toEqual(['023', '754', 'code 104'])
    expect([formatPower(0), formatPower(2), formatPower(3)]).toEqual(['High 50 W', 'Low 5 W', 'code 3'])
    expect(formatStep(4)).toBe('12.5 kHz')
    expect(formatStep(15)).toBe('code 15')
    expect(formatMode(1)).toBe('AM')
    expect(formatMode(7)).toBe('code 7')
  })
})
