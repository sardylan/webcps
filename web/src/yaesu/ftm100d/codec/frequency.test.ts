import { describe, expect, it } from 'vitest'
import { checkFrequency, decodeFrequency, encodeFrequency, formatMhz, parseMhz } from './frequency'

const bytes = (...b: number[]): Uint8Array => Uint8Array.from(b)

describe('decodeFrequency', () => {
  it.each([
    [[0x01, 0x44, 0x00], 144_000_000],
    [[0x81, 0x45, 0x32], 145_325_000],
    [[0x41, 0x45, 0x61], 145_612_500],
    [[0xc1, 0x44, 0x88], 144_887_500],
    [[0x04, 0x30, 0x00], 430_000_000],
    [[0x08, 0x50, 0x00], 850_000_000],
    [[0xa1, 0x45, 0x00], 145_006_250],
    [[0xd1, 0x18, 0x00], 118_008_330],
    [[0x71, 0x44, 0x00], 144_000_000],
  ])('decodes %j', (field, hz) => {
    expect(decodeFrequency(bytes(...field))).toBe(hz)
  })
})

describe('encodeFrequency', () => {
  it('is the inverse of decodeFrequency', () => {
    ;[108_000_000, 144_887_500, 145_612_500, 145_006_250, 118_016_660, 433_550_000, 999_998_750].forEach((hz) => {
      expect(decodeFrequency(encodeFrequency(hz, bytes(0, 0, 0)))).toBe(hz)
    })
  })

  it('writes the fine-offset index', () => {
    expect([...encodeFrequency(145_325_000, bytes(0, 0, 0))]).toEqual([0x81, 0x45, 0x32])
    expect([...encodeFrequency(145_006_250, bytes(0, 0, 0))]).toEqual([0xa1, 0x45, 0x00])
  })

  it('keeps a previous field holding the same frequency', () => {
    expect([...encodeFrequency(144_000_000, bytes(0x71, 0x44, 0x00))]).toEqual([0x71, 0x44, 0x00])
  })
})

describe('checkFrequency', () => {
  it('accepts the 2.5, 6.25 and 8.33 kHz steps in range', () => {
    ;[145_612_500, 145_006_250, 118_008_330, 999_998_750].forEach((hz) => expect(checkFrequency(hz).ok).toBe(true))
  })

  it('refuses out of range, off-grid and non-integer values', () => {
    expect(checkFrequency(100_000_000).ok).toBe(false)
    expect(checkFrequency(1_000_000_000).ok).toBe(false)
    expect(checkFrequency(145_001_000).ok).toBe(false)
    expect(checkFrequency(145.5).ok).toBe(false)
  })
})

describe('parseMhz', () => {
  it('parses MHz with a dot or a comma', () => {
    expect(parseMhz('145.6125')).toEqual({ ok: true, value: 145_612_500 })
    expect(parseMhz(' 430,1 ')).toEqual({ ok: true, value: 430_100_000 })
    expect(parseMhz('144')).toEqual({ ok: true, value: 144_000_000 })
  })

  it('refuses text that is not a frequency', () => {
    expect(parseMhz('').ok).toBe(false)
    expect(parseMhz('abc').ok).toBe(false)
    expect(parseMhz('145.1234567').ok).toBe(false)
  })
})

describe('formatMhz', () => {
  it('shows 4 decimals, or 5 when needed', () => {
    expect(formatMhz(145_600_000)).toBe('145.6000')
    expect(formatMhz(144_887_500)).toBe('144.8875')
    expect(formatMhz(145_002_500)).toBe('145.0025')
    expect(formatMhz(145_006_250)).toBe('145.00625')
    expect(formatMhz(118_008_330)).toBe('118.00833')
    expect(formatMhz(999_998_750)).toBe('999.99875')
  })
})
