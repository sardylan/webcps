// Tables of small records with a few fields each (rowTables.ts), all shown by one component (ui/RowsPanel.tsx).
// Here are the kinds of field they are made of.

import { formatMhz, parseMhz } from '../../../codec/frequency'
import { fail, message, ok, type Label, type Result } from '../../../codec/result'
import { decimal, decodeText, printable } from '../../../codec/settings'
import { byteAt, bytesAt, numberBytes, patchImage, readNumber, type Area, type D878Image, type Patch } from './image'
import type { Bits } from './tables'

export interface TextCell {
  label: Label
  value: string
  max: number
  character: (c: string) => string | null
  write: (text: string) => Result<D878Image>
}
export interface ChoiceCell {
  label: Label
  value: number
  options: readonly (readonly [code: number, label: Label])[]
  write: (code: number) => D878Image
}
export type Cell = TextCell | ChoiceCell

export interface RowTable {
  id: string
  /** Everything stored about it. */
  areas: readonly Area[]
  count: number
  used: (image: D878Image) => number[]
  /** The fields of a row, the same ones for every row. */
  cells: (image: D878Image, place: number) => Cell[]
  /** The name of a row that has no number. */
  rowName?: (place: number) => Label
  /** Missing when the rows are always the same. A new key is made of the random bytes. */
  add?: (image: D878Image, place: number, random: Uint8Array) => D878Image
  remove?: (image: D878Image, place: number) => D878Image
  /** Where a row is stored, with its bits, to move it; missing when the order is not free. */
  parts?: (place: number) => Area[]
  bits?: readonly Bits[]
}

export const column = (name: string): Label => message(`anytone/d878uvii:column.${name}`)

/** What `encode` gives goes at the address; a text left as stored is accepted as it is. */
const textCell = (
  image: D878Image,
  label: string,
  value: string,
  max: number,
  character: TextCell['character'],
  encode: (text: string) => Result<Patch[]>,
): TextCell => ({
  label: column(label),
  value,
  max,
  character,
  write: (text) => {
    if (text === value) {
      return ok(image)
    }
    if (text.length > max || ![...text].every((c) => character(c) === c)) {
      return fail(text.length > max ? message('error.nameLength', { max }) : 'error.nameCharacter')
    }
    const patches = encode(text)
    return patches.ok ? ok(patchImage(image, patches.value)) : patches
  },
})

/** ASCII, with `pad` after it up to the end of the field. */
export const text = (image: D878Image, label: string, address: number, length: number, character = printable, pad = 0): TextCell =>
  textCell(image, label, decodeText(bytesAt(image, address, length)).trimEnd(), length, character, (typed) =>
    ok([[address, Array.from({ length }, (_, i) => (i < typed.length ? typed.charCodeAt(i) : pad))]]),
  )

const digit = (c: string): string | null => (/^\d$/.test(c) ? c : null)

/** A number as typed; empty is `none`, where there can be none. The stored one is `by` less. */
export const number = (
  image: D878Image,
  label: string,
  address: number,
  length: number,
  { min = 0, max, none, by = 0 }: { min?: number; max: number; none?: number; by?: number },
): TextCell => {
  const stored = readNumber(bytesAt(image, address, length), 0, length)
  return textCell(image, label, stored === none ? '' : String(stored + by), String(max).length, digit, (typed) =>
    typed === '' && none !== undefined
      ? ok([[address, numberBytes(none, length)]])
      : typed !== '' && Number(typed) >= min && Number(typed) <= max
        ? ok([[address, numberBytes(Number(typed) - by, length)]])
        : fail(message('error.range', { min, max })),
  )
}

/** A frequency in MHz, stored as `encode` says. */
export const megahertz = (image: D878Image, label: string, address: number, hz: number, encode: (hz: number) => number[], valid: (hz: number) => boolean, error: string): TextCell =>
  textCell(image, label, formatMhz(hz), 9, decimal, (typed) => {
    const next = parseMhz(typed)
    return !next.ok ? next : valid(next.value) ? ok([[address, encode(next.value)]]) : fail(error)
  })

/** A tone in hertz, stored in tenths. */
export const hertz = (image: D878Image, label: string, address: number): TextCell =>
  textCell(image, label, (readNumber(bytesAt(image, address, 2), 0, 2) / 10).toFixed(1), 6, decimal, (typed) => {
    const tenths = /^\d+(\.\d?)?$/.test(typed) ? Math.round(Number(typed) * 10) : Number.NaN
    return tenths >= 0 && tenths <= 50_000 ? ok([[address, numberBytes(tenths, 2)]]) : fail(message('error.range', { min: 0, max: 5000 }))
  })

export const DTMF_DIGITS = '0123456789ABCD*#'
export const HEX_DIGITS = '0123456789ABCDEF'
export const digitOf = (digits: string) => (c: string): string | null => (digits.includes(c.toUpperCase()) ? c.toUpperCase() : null)

/** A byte for each digit, up to the first one that is not a digit. */
export const decodeDigits = (field: Uint8Array, digits: string): string => {
  const end = field.findIndex((b) => b >= digits.length)
  return [...(end < 0 ? field : field.subarray(0, end))].map((b) => digits[b] ?? '').join('')
}
export const encodeDigits = (typed: string, digits: string, length: number, pad: number): number[] =>
  Array.from({ length }, (_, i) => (i < typed.length ? digits.indexOf(typed[i] ?? '') : pad))

/** A code of digits, a byte each, with its length elsewhere when there is a place for it. */
export const code = (image: D878Image, label: string, address: number, max: number, digits: string, lengthAt?: number): TextCell => {
  const field = bytesAt(image, address, lengthAt === undefined ? max : Math.min(max, byteAt(bytesAt(image, lengthAt, 1), 0)))
  return textCell(image, label, decodeDigits(field, digits), max, digitOf(digits), (typed) =>
    ok([
      [address, encodeDigits(typed, digits, max, lengthAt === undefined ? 0xff : 0)],
      ...(lengthAt === undefined ? [] : [[lengthAt, [typed.length]] as const]),
    ]),
  )
}

const hexOf = (bytes: Uint8Array): string => Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('').toUpperCase()
export const hexBytes = (typed: string): number[] => (typed.match(/../g) ?? []).map((pair) => Number.parseInt(pair, 16))

/** Two digits in each byte, as many as the byte at `lengthAt` says. */
export const packed = (image: D878Image, label: string, address: number, bytes: number, digits: string, lengthAt: number, max = bytes * 2): TextCell =>
  textCell(image, label, hexOf(bytesAt(image, address, bytes)).slice(0, byteAt(bytesAt(image, lengthAt, 1), 0)), max, digitOf(digits), (typed) =>
    ok([[address, hexBytes(typed.padEnd(bytes * 2, '0'))], [lengthAt, [typed.length]]]),
  )

/** The digits of a field with two in each byte; a last one without a pair is alone in its byte. */
export const keyDigits = (field: Uint8Array, count: number): string => {
  const digits = hexOf(field).slice(0, count + (count % 2))
  return count % 2 === 0 ? digits : digits.slice(0, -2) + digits.slice(-1)
}

/** A key in hexadecimal, from the start of its field; `sizes` are the digits it may have, and `sizeAt` where they are told. */
export const key = (image: D878Image, label: string, address: number, bytes: number, sizes: readonly number[], sizeAt?: number): TextCell => {
  const size = sizeAt === undefined ? bytes * 2 : Math.min(bytes * 2, byteAt(bytesAt(image, sizeAt, 1), 0))
  return textCell(image, label, keyDigits(bytesAt(image, address, bytes), size), bytes * 2, digitOf(HEX_DIGITS), (typed) =>
    sizes.includes(typed.length)
      ? ok([[address, hexBytes(typed.padEnd(bytes * 2, '0'))], ...(sizeAt === undefined ? [] : [[sizeAt, [typed.length]] as const])])
      : sizes.length === 1
        ? fail(message('anytone/d878uvii:error.keyLength', { digits: sizes[0] ?? 0 }))
        : fail(message('anytone/d878uvii:error.keyLengths', { short: sizes[0] ?? 0, long: sizes[1] ?? 0 })),
  )
}

export const choice = (image: D878Image, label: string, address: number, options: ChoiceCell['options']): ChoiceCell => ({
  label: column(label),
  value: byteAt(bytesAt(image, address, 1), 0),
  options,
  write: (code) => patchImage(image, [[address, [code]]]),
})
export const named = (labels: readonly Label[]): ChoiceCell['options'] => labels.map((label, code) => [code, label])
