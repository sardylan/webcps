// Frequencies of the FT-70D record (doc/analysis/FT70D/ft70d-format.md): 6 BCD digits in kHz. The
// part below 1 kHz of a 6.25 or 8.33 kHz channel is not stored: it comes back from the channel
// grid of the memory's step, kept in byte 0 (tables.ts GRID_OF_STEP).

import { fail, ok, type Result } from '../result'

export const MIN_HZ = 500_000
export const MAX_HZ = 999_999_000

const fromBcd = (byte: number): number | null => {
  const high = byte >> 4
  const low = byte & 0x0f
  return high > 9 || low > 9 ? null : high * 10 + low
}

const bcd = (value: number): number => (Math.floor(value / 10) << 4) | value % 10

/** Reads 3 BCD bytes as kHz; null when a digit is not BCD (an erased record holds 0xFF). */
export const decodeKhz = (field: Uint8Array): number | null => {
  const [a, b, c] = [fromBcd(field[0] ?? 0xff), fromBcd(field[1] ?? 0xff), fromBcd(field[2] ?? 0xff)]
  return a === null || b === null || c === null ? null : a * 10_000 + b * 100 + c
}

export const encodeKhz = (khz: number): Uint8Array =>
  Uint8Array.of(bcd(Math.floor(khz / 10_000) % 100), bcd(Math.floor(khz / 100) % 100), bcd(khz % 100))

/** The frequency of a stored kHz value on a channel grid (0 whole kHz, 1 6.25, 2 9, 3 8.33 kHz). */
export const onGrid = (khz: number, grid: number): number => {
  const hz = khz * 1_000
  if (grid === 1) {
    return Math.ceil(hz / 6_250) * 6_250
  }
  if (grid === 3) {
    // Rounded to 10 Hz, as the FTM-100D stores 8.33 kHz channels and as the page shows them.
    return Math.round((Math.ceil((hz * 3) / 25_000) * 25_000) / 30) * 10
  }
  return hz
}

/** Checks that a frequency is in the radio's range and can be stored with the grid of a step. */
export const checkFrequency = (hz: number, grid: number): Result<number> =>
  !Number.isInteger(hz)
    ? fail('not a valid frequency')
    : hz < MIN_HZ || hz > MAX_HZ
      ? fail('outside 0.500–999.999 MHz')
      : onGrid(Math.floor(hz / 1_000), grid) !== hz
        ? fail(
            grid === 1
              ? 'not on the 6.25 kHz channel grid of this step'
              : grid === 3
                ? 'not on the 8.33 kHz channel grid of this step'
                : 'not on a whole kHz: choose a 6.25, 12.5 or 8.33 kHz step for this frequency',
          )
        : ok(hz)

/** Checks an offset or a split TX frequency: whole kHz, as stored. */
export const checkKhz = (hz: number, max = MAX_HZ): Result<number> =>
  !Number.isInteger(hz) || hz < 0 || hz > max
    ? fail(`must be 0–${(max / 1_000_000).toFixed(3)} MHz`)
    : hz % 1_000 !== 0
      ? fail('stored in whole kHz')
      : ok(hz)
