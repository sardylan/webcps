// Positions: degrees, minutes, hundredths of a minute, and 1 in the south or the west; all 0xFF when there is none.

import { fail, ok, type Result } from '../../../codec/result'
import { decimal } from '../../../codec/settings'
import { byteAt } from './image'

export const latitudeOrLongitude = (c: string): string | null => (/^[-−]$/.test(c) ? '-' : decimal(c))

/** Four decimals tell every hundredth of a minute from the next one. */
export const degreesText = (field: Uint8Array): string =>
  byteAt(field, 0) === 0xff ? '' : `${byteAt(field, 3) === 1 ? '-' : ''}${(byteAt(field, 0) + (byteAt(field, 1) + byteAt(field, 2) / 100) / 60).toFixed(4)}`

export const encodeDegrees = (text: string, limit: number): Result<number[]> => {
  if (text === '') {
    return ok([0xff, 0xff, 0xff, 0xff])
  }
  const value = /^-?\d{1,3}(\.\d*)?$/.test(text) ? Math.round(Math.abs(Number(text)) * 6_000) : Number.NaN
  return value <= limit * 6_000
    ? ok([Math.floor(value / 6_000), Math.floor((value % 6_000) / 100), value % 100, text.startsWith('-') ? 1 : 0])
    : fail('anytone/d878uvii:error.degrees', { max: limit })
}
