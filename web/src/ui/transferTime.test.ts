import { describe, expect, it } from 'vitest'
import { clockText, durationText, timeLeft } from './transferTime'

describe('the time of a transfer', () => {
  it('goes by the average speed since the first bytes', () => {
    const start = { at: 50_000, done: 1_000 }
    expect(timeLeft(start, { at: 60_000, done: 2_000 }, 5_000)).toBe(30_000)
    expect(timeLeft(start, { at: 60_000, done: 5_000 }, 5_000)).toBe(0)
    expect(timeLeft(start, { at: 52_000, done: 2_000 }, 5_000)).toBeNull()
    expect(timeLeft(start, { at: 60_000, done: 1_000 }, 5_000)).toBeNull()
  })

  it('is written with its two largest units', () => {
    const text = (seconds: number) => durationText(seconds * 1000, 'en')
    expect([0, 45, 60, 250, 3600, 8750, 3599.6].map(text)).toEqual(['0 sec', '45 sec', '1 min', '4 min 10 sec', '1 hr', '2 hr 26 min', '1 hr'])
  })

  it('names the day of an end that is not today', () => {
    const now = new Date(2026, 0, 1, 23, 0).getTime()
    expect(clockText(now + 30 * 60_000, now, 'it')).toBe('23:30')
    // The words between the day and the time depend on the browser.
    expect(clockText(now + 90 * 60_000, now, 'it')).toMatch(/^venerdì.* 00:30$/)
  })
})
