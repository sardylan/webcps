import { describe, expect, it } from 'vitest'
import en from '../../locales/en.json'
import { PICTURES, pictureOf, SYMBOLS, tableOf } from './symbols'

const TABLES = ['primary', 'alternate'] as const

describe('the APRS symbols', () => {
  it('have a name each', () => {
    for (const table of TABLES) {
      expect(Object.keys(en.aprs.names[table])).toEqual(SYMBOLS[table].map((symbol) => `c${symbol.charCodeAt(0)}`))
    }
  })

  it('have a picture each, and no picture is left over', () => {
    const pictures = TABLES.flatMap((table) => SYMBOLS[table].map((symbol) => pictureOf(table, symbol)))
    expect(pictures).not.toContain(undefined)
    expect(Object.keys(PICTURES)).toHaveLength(pictures.length)
  })

  it('are in the table of their first character, or of an overlay', () => {
    expect(['/', '\\', '7', 'W', 'w', '&', ''].map(tableOf)).toEqual(['primary', 'alternate', 'alternate', 'alternate', null, null, null])
  })
})
