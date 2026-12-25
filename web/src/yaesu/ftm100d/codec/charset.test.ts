import { describe, expect, it } from 'vitest'
import { decodeName, encodeName, NAME_PAD, UNKNOWN_CHAR } from './charset'

const field = (...codes: number[]): Uint8Array =>
  Uint8Array.from([...codes, ...Array<number>(8 - codes.length).fill(NAME_PAD)])

describe('decodeName', () => {
  it('decodes digits, letters, dash and space', () => {
    // "AO-85  1" as stored in the sample backup
    expect(decodeName(Uint8Array.of(0x0a, 0x18, 0x4a, 0x08, 0x05, 0x64, 0x64, 0x01))).toEqual({
      text: 'AO-85  1',
      exact: true,
    })
    // "Simp V1"
    expect(decodeName(field(0x1c, 0x2c, 0x30, 0x33, 0x64, 0x1f, 0x01))).toEqual({ text: 'Simp V1', exact: true })
  })

  it('decodes an empty field', () => {
    expect(decodeName(field())).toEqual({ text: '', exact: true })
  })

  it('marks codes that are not known', () => {
    expect(decodeName(field(0x0a, 0x3e))).toEqual({ text: `A${UNKNOWN_CHAR}`, exact: false })
  })
})

describe('encodeName', () => {
  it('encodes and pads', () => {
    const r = encodeName('RPT0AB')
    expect(r.ok && [...r.value]).toEqual([0x1b, 0x19, 0x1d, 0x00, 0x0a, 0x0b, NAME_PAD, NAME_PAD])
  })

  it('round-trips with decodeName', () => {
    const r = encodeName('Ab-9 z')
    expect(r.ok && decodeName(r.value).text).toBe('Ab-9 z')
  })

  it('drops trailing spaces and accepts an empty name', () => {
    const r = encodeName('X  ')
    expect(r.ok && decodeName(r.value).text).toBe('X')
    const empty = encodeName('')
    expect(empty.ok && [...empty.value]).toEqual(Array<number>(8).fill(NAME_PAD))
  })

  it('refuses long names and unknown characters', () => {
    expect(encodeName('123456789').ok).toBe(false)
    const r = encodeName('A/B')
    expect(!r.ok && r.error.values).toEqual({ characters: '"/"' })
  })
})
