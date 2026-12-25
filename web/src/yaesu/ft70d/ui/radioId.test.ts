import { describe, expect, it } from 'vitest'
import { formatRadioId, parseRadioId } from './radioId'

// The identification of the FT-70D the cable transfer was checked on.
const ID = Uint8Array.of(0x41, 0x48, 0x35, 0x31, 0x47, 0x02, 0x00, 0x02, 0x01, 0x01)

describe('stored radio identification', () => {
  it('round-trips', () => {
    expect(formatRadioId(ID)).toBe('41483531470200020101')
    expect(parseRadioId(formatRadioId(ID))).toEqual(ID)
  })

  it('refuses what is not an FT-70D identification', () => {
    expect(parseRadioId(null)).toBeNull()
    expect(parseRadioId('4148')).toBeNull()
    expect(parseRadioId('41483531480200020101')).toBeNull() // AH51H
    expect(parseRadioId('41483531470200020201')).toBeNull() // byte 8 = 2
    expect(parseRadioId('41483531470200020101ff')).toBeNull()
  })
})
