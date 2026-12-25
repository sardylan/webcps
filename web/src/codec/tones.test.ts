import { describe, expect, it } from 'vitest'
import { unknownCode } from './result'
import { CTCSS_TONES_HZ, DCS_CODES, formatDcs, formatTone } from './tones'

describe('tones', () => {
  it('has the 50 standard tones and the 104 standard codes', () => {
    expect(CTCSS_TONES_HZ).toHaveLength(50)
    expect(CTCSS_TONES_HZ[12]).toBe(100.0)
    expect(CTCSS_TONES_HZ[22]).toBe(141.3)
    expect(DCS_CODES).toHaveLength(104)
    expect(new Set(DCS_CODES).size).toBe(104)
    expect(DCS_CODES.every((c) => /^[0-7]{3}$/.test(c))).toBe(true)
  })

  it('formats known and unknown indexes', () => {
    expect(formatTone(8)).toBe('88.5 Hz')
    expect(formatTone(60)).toEqual(unknownCode(60))
    expect([formatDcs(0), formatDcs(103), formatDcs(104)]).toEqual(['023', '754', unknownCode(104)])
  })
})
