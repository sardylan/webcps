// Value tables of the channel record (doc/analysis/FTM100D/ftm100d-dat-format.md §3, §5.7).

/** CTCSS tones in hertz, in the order of their index in the record (byte 9, bits 5-0). */
export const CTCSS_TONES_HZ: readonly number[] = [
  67.0, 69.3, 71.9, 74.4, 77.0, 79.7, 82.5, 85.4, 88.5, 91.5, 94.8, 97.4, 100.0, 103.5, 107.2,
  110.9, 114.8, 118.8, 123.0, 127.3, 131.8, 136.5, 141.3, 146.2, 151.4, 156.7, 159.8, 162.2,
  165.5, 167.9, 171.3, 173.8, 177.3, 179.9, 183.5, 186.2, 189.9, 192.8, 196.6, 199.5, 203.5,
  206.5, 210.7, 218.1, 225.7, 229.1, 233.6, 241.8, 250.3, 254.1,
]

/** Tuning steps by code (byte 5, bits 3-0) (ftm100d-dat-format.md §3). */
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
])

/** Modulation modes by code (byte 1, bits 5-4). */
export const MODES: ReadonlyMap<number, string> = new Map([
  [0, 'FM'],
  [1, 'AM'],
  [2, 'NFM'],
])

/**
 * DCS codes (octal, as the radio shows them) by index (byte 10, bits 6-0): the 104 standard
 * codes, from 023 at index 0, the radio's default.
 */
export const DCS_CODES: readonly string[] = [
  '023', '025', '026', '031', '032', '036', '043', '047', '051', '053', '054', '065', '071',
  '072', '073', '074', '114', '115', '116', '122', '125', '131', '132', '134', '143', '145',
  '152', '155', '156', '162', '165', '172', '174', '205', '212', '223', '225', '226', '243',
  '244', '245', '246', '251', '252', '255', '261', '263', '265', '266', '271', '274', '306',
  '311', '315', '325', '331', '332', '343', '346', '351', '356', '364', '365', '371', '411',
  '412', '413', '423', '431', '432', '445', '446', '452', '454', '455', '462', '464', '465',
  '466', '503', '506', '516', '523', '526', '532', '546', '565', '606', '612', '624', '627',
  '631', '632', '654', '662', '664', '703', '712', '723', '731', '732', '734', '743', '754',
]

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

/** Memory skip by code (byte 0, bits 6-5): skipped by scans, or the only ones scanned. */
export const SKIPS: ReadonlyMap<number, string> = new Map([
  [0, 'Off'],
  [1, 'Skip'],
  [2, 'Select'],
])

export const formatTone = (index: number): string => {
  const hz = CTCSS_TONES_HZ[index]
  return hz === undefined ? `code ${index}` : `${hz.toFixed(1)} Hz`
}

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

export const formatDcs = (index: number): string => DCS_CODES[index] ?? `code ${index}`

export const formatSquelch = (code: number): string => SQUELCH_TYPES.get(code) ?? `code ${code}`

export const formatPower = (code: number): string => POWERS.get(code) ?? `code ${code}`

export const formatSkip = (code: number): string => SKIPS.get(code) ?? `code ${code}`
