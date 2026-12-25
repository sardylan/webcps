// Value tables that Yaesu's radios share. What differs between them is in each radio's tables.ts.

import { message, type Label } from '../../codec/result'

/** Tuning steps by code. */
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

/** Memory skip by code: skipped by scans, or the only ones scanned. */
export const SKIPS: ReadonlyMap<number, Label> = new Map<number, Label>([
  [0, message('value.off')],
  [1, message('yaesu:skip.skip')],
  [2, message('yaesu:skip.select')],
])
