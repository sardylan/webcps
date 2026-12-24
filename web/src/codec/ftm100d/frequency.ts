// Frequency fields (doc/analysis/FTM100D/ftm100d-dat-format.md §3.1): three bytes,
//   byte 0: bits 7-4 = fine-offset index (FINE_OFFSETS_HZ), bits 3-0 = 100 MHz digit
//   byte 1: BCD 10 MHz | 1 MHz
//   byte 2: BCD 100 kHz | 10 kHz
// The frequency is the 10 kHz base plus the fine offset, which covers the 2.5, 6.25 and
// 8.33 kHz channel steps.

import { fail, ok, type Result } from '../result'

/** Lowest frequency the radio receives. */
export const MIN_HZ = 108_000_000

/**
 * Offsets added to the 10 kHz base, by index. Indexes
 * 1, 7, 9 and 15 also mean 0. The 8.33 kHz steps are rounded to 10 Hz, as the radio stores them.
 */
export const FINE_OFFSETS_HZ: readonly number[] = [
  0, 0, 1_250, 1_660, 2_500, 3_330, 3_750, 0, 5_000, 0, 6_250, 6_660, 7_500, 8_330, 8_750, 0,
]

/** Highest frequency the field can hold. */
export const MAX_HZ = 999_990_000 + 8_750

const bcd = (value: number): number => (Math.floor(value / 10) << 4) | value % 10

const fromBcd = (byte: number): number => (byte >> 4) * 10 + (byte & 0x0f)

/** Reads a frequency field, in hertz. */
export const decodeFrequency = (field: Uint8Array): number => {
  const [b0 = 0, b1 = 0, b2 = 0] = field
  const tenKhzUnits = (b0 & 0x0f) * 10_000 + fromBcd(b1) * 100 + fromBcd(b2)
  return tenKhzUnits * 10_000 + (FINE_OFFSETS_HZ[b0 >> 4] ?? 0)
}

/** Index of the fine offset of a frequency, or -1 when it has none. */
const fineIndex = (hz: number): number => FINE_OFFSETS_HZ.indexOf(hz % 10_000)

/** Checks that a frequency can be stored and the radio receives it. */
export const checkFrequency = (hz: number): Result<number> =>
  !Number.isInteger(hz)
    ? fail('not a valid frequency')
    : hz < MIN_HZ || hz > MAX_HZ
      ? fail('outside 108.000–999.99875 MHz')
      : fineIndex(hz) < 0
        ? fail('not on a 2.5, 6.25 or 8.33 kHz channel step')
        : ok(hz)

/**
 * Writes a frequency into a field. When the previous field already holds this frequency it is
 * kept byte for byte (an offset of 0 has four indexes). The frequency must have passed
 * {@link checkFrequency}.
 */
export const encodeFrequency = (hz: number, previous: Uint8Array): Uint8Array => {
  if (decodeFrequency(previous) === hz) {
    return previous.slice(0, 3)
  }
  const tenKhzUnits = Math.floor(hz / 10_000)
  return Uint8Array.of(
    (Math.max(0, fineIndex(hz)) << 4) | Math.floor(tenKhzUnits / 10_000),
    bcd(Math.floor(tenKhzUnits / 100) % 100),
    bcd(tenKhzUnits % 100),
  )
}

export { formatMhz, parseMhz } from '../frequency'
