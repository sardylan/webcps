import { describe, expect, it } from 'vitest'
import { parseMhzFrom } from './frequency'

describe('parseMhzFrom', () => {
  it('adds or takes away a shift that starts with a sign', () => {
    expect(parseMhzFrom('-0.6', 145_612_500)).toEqual({ ok: true, value: 145_012_500 })
    expect(parseMhzFrom('+7,6', 430_025_000)).toEqual({ ok: true, value: 437_625_000 })
    expect(parseMhzFrom('145.5', 430_025_000)).toEqual({ ok: true, value: 145_500_000 })
  })

  it('refuses a sign alone, and a shift below zero', () => {
    expect(parseMhzFrom('-', 145_612_500).ok).toBe(false)
    expect(parseMhzFrom('-600', 145_612_500).ok).toBe(false)
  })
})
