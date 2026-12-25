// Value tables of the FT-70D memory record (doc/analysis/FT70D/ft70d-format.md; the value names
// follow the open-source CHIRP driver).

import { message, unknownCode, type Label } from '../../../codec/result'
import { SKIPS, STEPS as YAESU_STEPS } from '../../codec/tables'

/** Memory skip: directory byte, bits 3-2. */
export { SKIPS }

/** Tuning steps by index (byte 1, bits 3-0). 9 kHz is for the medium-wave broadcast band. */
export const STEPS: ReadonlyMap<number, string> = new Map([...YAESU_STEPS, [10, '9 kHz']])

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
export const POWERS: ReadonlyMap<number, Label> = new Map<number, Label>([
  [3, message('yaesu:power.high', { watts: '5' })],
  [2, message('yaesu:power.mid', { watts: '2.5' })],
  [1, message('yaesu:power.low', { watts: '0.5' })],
])

/**
 * Squelch types by code (byte 5, bits 3-0). 9–11 are the SQL EXPANSION types. Codes 5 and 8
 * (JR FREQ, Japanese models, and unused) are kept as read but not offered.
 */
export const SQUELCH_TYPES: ReadonlyMap<number, Label> = new Map<number, Label>([
  [0, message('value.off')],
  [1, message('yaesu:squelch.toneEnc')],
  [2, message('yaesu:squelch.toneSql')],
  [3, 'DCS'],
  [4, message('yaesu:squelch.revTone')],
  [6, message('yaesu:squelch.prFreq')],
  [7, 'Pager'],
  [9, message('yaesu:squelch.dcsEnc')],
  [10, message('yaesu:squelch.toneDcs')],
  [11, 'DCS TSQL'],
])

/** Squelch types that use the CTCSS tone, the DCS code, or both. */
export const TONE_SQUELCH = new Set([1, 2, 4, 10, 11])
export const DCS_SQUELCH = new Set([3, 9, 10, 11])
export const PR_FREQ_SQUELCH = 6

/** DCS polarity by code (byte 29, bits 7-5): receive (normal, reverse, both) and transmit. */
export const DCS_POLARITIES: ReadonlyMap<number, Label> = new Map<number, Label>([
  [0, message('yaesu/ft70d:polarity.0')],
  [1, message('yaesu/ft70d:polarity.1')],
  [2, message('yaesu/ft70d:polarity.2')],
  [3, message('yaesu/ft70d:polarity.3')],
  [4, message('yaesu/ft70d:polarity.4')],
  [5, message('yaesu/ft70d:polarity.5')],
])

/** PR FREQ tones: 300–3000 Hz in 100 Hz steps, stored as (tone − 300) / 100 (byte 29, bits 4-0). */
export const PR_TONE_CODES: readonly number[] = Array.from({ length: 28 }, (_, i) => i)

export const formatPrTone = (code: number): Label => (code < 28 ? `${300 + code * 100} Hz` : unknownCode(code))

/** RF squelch by code (byte 30, bits 3-0). */
export const RF_SQUELCH: ReadonlyMap<number, Label> = new Map<number, Label>([
  [0, message('value.off')],
  ...Array.from({ length: 9 }, (_, i): [number, Label] => [i + 1, `S${i + 1}`]),
])

/** Digital mode of a memory (byte 5 bits 5-4 and byte 30 bits 7-6). */
export type Digital = 'analog' | 'dn' | 'vw' | 'ams-analog' | 'ams-dn' | 'ams-vw'

export const DIGITAL_MODES: ReadonlyMap<Digital, Label> = new Map<Digital, Label>([
  ['analog', message('yaesu/ft70d:digital.analog')],
  ['dn', message('yaesu/ft70d:digital.dn')],
  ['vw', message('yaesu/ft70d:digital.vw')],
  ['ams-analog', message('yaesu/ft70d:digital.ams-analog')],
  ['ams-dn', message('yaesu/ft70d:digital.ams-dn')],
  ['ams-vw', message('yaesu/ft70d:digital.ams-vw')],
])

const label = (table: ReadonlyMap<number, Label>, code: number): Label => table.get(code) ?? unknownCode(code)

export const formatStep = (code: number): Label => label(STEPS, code)
export const formatMode = (code: number): Label => label(MODES, code)
export const formatPower = (code: number): Label => label(POWERS, code)
export const formatSquelch = (code: number): Label => label(SQUELCH_TYPES, code)
export const formatSkip = (code: number): Label => label(SKIPS, code)
