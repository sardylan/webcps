import { describe, expect, it } from 'vitest'
import { fitDecimal, fitText } from './fields'

describe('fitDecimal', () => {
  it('keeps digits and one decimal point', () => {
    expect(fitDecimal('145.6500', 8)).toEqual({ text: '145.6500', caret: 8 })
    expect(fitDecimal('14a5.6', 3)).toEqual({ text: '145.6', caret: 2 })
    expect(fitDecimal('145.65.', 7)).toEqual({ text: '145.65', caret: 6 })
    expect(fitDecimal(' 145 MHz', 8)).toEqual({ text: '145', caret: 3 })
    expect(fitDecimal('-0.6', 4)).toEqual({ text: '0.6', caret: 3 })
  })

  it('turns a comma into the decimal point', () => {
    expect(fitDecimal('145,65', 6)).toEqual({ text: '145.65', caret: 6 })
    expect(fitDecimal('145.6,5', 6)).toEqual({ text: '145.65', caret: 5 })
  })
})

describe('fitText', () => {
  it('may change the characters it keeps', () => {
    const upper = (c: string) => (/[a-z]/i.test(c) ? c.toUpperCase() : null)
    expect(fitText('ab1c', 3, upper, 3)).toEqual({ text: 'ABC', caret: 2 })
    expect(fitText('abcd', 4, upper, 3)).toEqual({ text: 'ABC', caret: 3 })
  })
})
