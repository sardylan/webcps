// Frequencies as the user types and reads them, shared by every radio. Each radio stores them in
// its own way (<brand>/<radio>/codec/).

import { fail, ok, type Result } from './result'

/** Parses a frequency typed in MHz ("145.6125", "145,6125"), in hertz. */
export const parseMhz = (text: string): Result<number> => {
  const normalized = text.trim().replace(',', '.')
  if (!/^\d{1,3}(\.\d{0,6})?$/.test(normalized)) {
    return fail('error.typeMhz')
  }
  const [whole = '0', fraction = ''] = normalized.split('.')
  return ok(Number(whole) * 1_000_000 + Number(fraction.padEnd(6, '0')))
}

/** Parses a frequency, or a shift from another one when it starts with + or - ("-0.6", "+7.6"). */
export const parseMhzFrom = (text: string, fromHz: number): Result<number> => {
  const [, sign, shift = ''] = /^([+-])(.*)$/.exec(text.trim()) ?? []
  if (!sign) {
    return parseMhz(text)
  }
  const hz = parseMhz(shift)
  const sum = hz.ok ? fromHz + (sign === '-' ? -hz.value : hz.value) : -1
  return sum >= 0 ? ok(sum) : fail('error.typeMhz')
}

/**
 * Formats a frequency in MHz: 4 decimals, or 5 when the fine offset needs them
 * (145.00625, 118.00833).
 */
export const formatMhz = (hz: number): string => {
  const fraction = String(hz % 1_000_000).padStart(6, '0').slice(0, 5)
  return `${Math.floor(hz / 1_000_000)}.${fraction.endsWith('0') ? fraction.slice(0, 4) : fraction}`
}
