import { describe, expect, it } from 'vitest'
import en from '../locales/en.json'
import { placeOf, SYMBOLS, tableOf } from './aprsSymbols'

describe('the APRS symbols', () => {
  it('have a name each', () => {
    for (const table of ['primary', 'alternate'] as const) {
      expect(Object.keys(en.aprs.names[table])).toEqual(SYMBOLS[table].map((symbol) => `c${symbol.charCodeAt(0)}`))
    }
  })

  it('have their place in the picture', () => {
    expect(['!', '0', '1', '>', '~'].map(placeOf)).toEqual([[0, 0], [15, 0], [0, 1], [13, 1], [13, 5]])
  })

  it('are in the table of their first character, or of an overlay', () => {
    expect(['/', '\\', '7', 'W', 'w', '&', ''].map(tableOf)).toEqual(['primary', 'alternate', 'alternate', 'alternate', null, null, null])
  })
})
