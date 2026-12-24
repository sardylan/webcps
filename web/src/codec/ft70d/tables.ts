// Value tables of the FT-70D memory record (doc/analysis/FT70D/ft70d-format.md; the value names
// follow the open-source CHIRP driver).

export { CTCSS_TONES_HZ, DCS_CODES, formatDcs, formatTone } from '../ftm100d/tables'

/** Tuning steps by index (byte 1, bits 3-0). 9 kHz is for the medium-wave broadcast band. */
export const STEPS: ReadonlyMap<number, string> = new Map([
  [0, '5 kHz'],
  [1, '6.25 kHz'],
  [2, '8.33 kHz'],
  [3, '10 kHz'],
  [4, '12.5 kHz'],
  [5, '15 kHz'],
  [6, '20 kHz'],
  [7, '25 kHz'],
  [8, '50 kHz'],
  [9, '100 kHz'],
  [10, '9 kHz'],
])

/**
 * Channel grid of each step (byte 0 bits 1-0 and again bits 3-2): 0 = whole kHz
 * (5, 10, 15, 20 kHz), 1 = 6.25 kHz (6.25, 12.5, 25, 50, 100 kHz), 2 = 9 kHz, 3 = 8.33 kHz.
 */
export const GRID_OF_STEP: readonly number[] = [0, 1, 3, 0, 1, 0, 0, 1, 1, 1, 2]

/** Modulation by code (byte 1, bits 7-6). */
export const MODES: ReadonlyMap<number, string> = new Map([
  [0, 'FM'],
  [1, 'AM'],
])

/** TX power by code (byte 5, bits 7-6). */
export const POWERS: ReadonlyMap<number, string> = new Map([
  [3, 'High (5 W)'],
  [2, 'Mid (2.5 W)'],
  [1, 'Low (0.5 W)'],
])

/**
 * Squelch types by code (byte 5, bits 3-0). 9–11 are the SQL EXPANSION types. Codes 5 and 8
 * (JR FREQ, Japanese models, and unused) are kept as read but not offered.
 */
export const SQUELCH_TYPES: ReadonlyMap<number, string> = new Map([
  [0, 'Off'],
  [1, 'Tone enc'],
  [2, 'Tone SQL'],
  [3, 'DCS'],
  [4, 'Rev tone'],
  [6, 'PR freq'],
  [7, 'Pager'],
  [9, 'DCS enc'],
  [10, 'Tone DCS'],
  [11, 'DCS TSQL'],
])

/** Squelch types that use the CTCSS tone, the DCS code, or both. */
export const TONE_SQUELCH = new Set([1, 2, 4, 10, 11])
export const DCS_SQUELCH = new Set([3, 9, 10, 11])
export const PR_FREQ_SQUELCH = 6

/** DCS polarity by code (byte 29, bits 7-5): receive (normal, reverse, both) and transmit. */
export const DCS_POLARITIES: ReadonlyMap<number, string> = new Map([
  [0, 'RX normal, TX normal'],
  [1, 'RX reverse, TX normal'],
  [2, 'RX both, TX normal'],
  [3, 'RX normal, TX reverse'],
  [4, 'RX reverse, TX reverse'],
  [5, 'RX both, TX reverse'],
])

/** PR FREQ tones: 300–3000 Hz in 100 Hz steps, stored as (tone − 300) / 100 (byte 29, bits 4-0). */
export const PR_TONE_CODES: readonly number[] = Array.from({ length: 28 }, (_, i) => i)

export const formatPrTone = (code: number): string => (code < 28 ? `${300 + code * 100} Hz` : `code ${code}`)

/** RF squelch by code (byte 30, bits 3-0). */
export const RF_SQUELCH: ReadonlyMap<number, string> = new Map([
  [0, 'Off'],
  ...Array.from({ length: 9 }, (_, i): [number, string] => [i + 1, `S${i + 1}`]),
])

/** Memory skip by code (directory byte, bits 3-2). */
export const SKIPS: ReadonlyMap<number, string> = new Map([
  [0, 'Off'],
  [1, 'Skip'],
  [2, 'Select'],
])

/** Digital mode of a memory (byte 5 bits 5-4 and byte 30 bits 7-6). */
export type Digital = 'analog' | 'dn' | 'vw' | 'ams-analog' | 'ams-dn' | 'ams-vw'

export const DIGITAL_MODES: ReadonlyMap<Digital, string> = new Map([
  ['analog', 'Analog (FM/AM)'],
  ['dn', 'DN (digital voice)'],
  ['vw', 'VW (voice full rate)'],
  ['ams-analog', 'AMS, starting analog'],
  ['ams-dn', 'AMS, starting DN'],
  ['ams-vw', 'AMS, starting VW'],
])

const label = (table: ReadonlyMap<number, string>, code: number): string => table.get(code) ?? `code ${code}`

export const formatStep = (code: number): string => label(STEPS, code)
export const formatMode = (code: number): string => label(MODES, code)
export const formatPower = (code: number): string => label(POWERS, code)
export const formatSquelch = (code: number): string => label(SQUELCH_TYPES, code)
export const formatSkip = (code: number): string => label(SKIPS, code)
