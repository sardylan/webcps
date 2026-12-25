// Value tables of the channel record (doc/analysis/FTM100D/ftm100d-dat-format.md §3, §5.7).

import { message, unknownCode, type Label } from '../../../codec/result'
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
export const SQUELCH_TYPES: ReadonlyMap<number, Label> = new Map<number, Label>([
  [0, message('value.off')],
  [1, message('yaesu:squelch.toneEnc')],
  [2, message('yaesu:squelch.toneSql')],
  [3, message('yaesu:squelch.revTone')],
  [4, 'DCS'],
  [5, message('yaesu:squelch.prFreq')],
  [6, 'Pager'],
  [7, message('yaesu:squelch.dcsEnc')],
  [8, message('yaesu:squelch.toneDcs')],
  [9, 'DCS TSQL'],
  [10, message('yaesu:squelch.jrFreq')],
])

/** TX power levels by code (byte 9, bits 7-6; code 3 is unused). */
export const POWERS: ReadonlyMap<number, Label> = new Map<number, Label>([
  [0, message('yaesu:power.high', { watts: '50' })],
  [1, message('yaesu:power.mid', { watts: '20' })],
  [2, message('yaesu:power.low', { watts: '5' })],
])

/**
 * Tones of the PR FREQ squelch type (programmable reverse tone, menu 4 SIGNALING → 7 PRG REV
 * TONE: 300–3000 Hz in 100 Hz steps, 1500 Hz by default). Stored as the tone in units of 100 Hz,
 * 3–30 (bits 4-0 of byte 11).
 */
export const PR_TONE_CODES: readonly number[] = Array.from({ length: 28 }, (_, i) => i + 3)

export const formatPrTone = (code: number): Label =>
  PR_TONE_CODES.includes(code) ? `${code * 100} Hz` : unknownCode(code)

export const formatStep = (code: number): Label => STEPS.get(code) ?? unknownCode(code)

export const formatMode = (code: number): Label => MODES.get(code) ?? unknownCode(code)

export const formatSquelch = (code: number): Label => SQUELCH_TYPES.get(code) ?? unknownCode(code)

export const formatPower = (code: number): Label => POWERS.get(code) ?? unknownCode(code)

export const formatSkip = (code: number): Label => SKIPS.get(code) ?? unknownCode(code)
