// Value tables of the channel record (doc/analysis/FTM100D/ftm100d-dat-format.md §3, §5.7).

import { SKIPS, STEPS } from '../../codec/tables'

// In the record: the step in byte 5 (bits 3-0), the skip in byte 0 (bits 6-5), the index of the CTCSS
// tone in byte 9 (bits 5-0) and of the DCS code in byte 10 (bits 6-0) (codec/tones.ts).
export { SKIPS, STEPS }

/** Modulation modes by code (byte 1, bits 5-4). */
export const MODES: ReadonlyMap<number, string> = new Map([
  [0, 'FM'],
  [1, 'AM'],
  [2, 'NFM'],
])

/**
 * Squelch types by code (byte 5, bits 7-4), in the order of the radio's SQL TYPE menu; 7-9 are
 * the SQL EXPANSION types (ftm100d-dat-format.md §3).
 */
export const SQUELCH_TYPES: ReadonlyMap<number, string> = new Map([
  [0, 'Off'],
  [1, 'Tone enc'],
  [2, 'Tone SQL'],
  [3, 'Rev tone'],
  [4, 'DCS'],
  [5, 'PR freq'],
  [6, 'Pager'],
  [7, 'DCS enc'],
  [8, 'Tone DCS'],
  [9, 'DCS TSQL'],
  [10, 'JR freq'],
])

/** TX power levels by code (byte 9, bits 7-6; code 3 is unused). */
export const POWERS: ReadonlyMap<number, string> = new Map([
  [0, 'High 50 W'],
  [1, 'Mid 20 W'],
  [2, 'Low 5 W'],
])

/**
 * Tones of the PR FREQ squelch type (programmable reverse tone, menu 4 SIGNALING → 7 PRG REV
 * TONE: 300–3000 Hz in 100 Hz steps, 1500 Hz by default). Stored as the tone in units of 100 Hz,
 * 3–30 (bits 4-0 of byte 11).
 */
export const PR_TONE_CODES: readonly number[] = Array.from({ length: 28 }, (_, i) => i + 3)

export const formatPrTone = (code: number): string =>
  PR_TONE_CODES.includes(code) ? `${code * 100} Hz` : `code ${code}`

export const formatStep = (code: number): string => STEPS.get(code) ?? `code ${code}`

export const formatMode = (code: number): string => MODES.get(code) ?? `code ${code}`

export const formatSquelch = (code: number): string => SQUELCH_TYPES.get(code) ?? `code ${code}`

export const formatPower = (code: number): string => POWERS.get(code) ?? `code ${code}`

export const formatSkip = (code: number): string => SKIPS.get(code) ?? `code ${code}`
