// Setup-menu settings of a radio, each described once: where it is, how its value is stored,
// and the values it may take. Shared by every radio; each radio lists its own settings
// (<brand>/<radio>/codec/).

import { unknownCode, type Label } from './result'

/** A value the setting may take: `code` is what is stored in its bits. */
export interface MenuOption {
  code: number
  label: Label
}

export type MenuValues = { kind: 'options'; options: readonly MenuOption[] } | { kind: 'number'; min: number; max: number; unit: string }

export interface MenuSetting {
  id: string
  /** The key of the name of its group in the menu. */
  group: string
  /** The key of its name. */
  label: string
  /** Where it is, for example "0x2C5" or "0x0E3 bit 0". */
  where: string
  values: MenuValues
  /** The key of a text shown next to it: something not certain about this setting. */
  note?: string
  /** The stored value, as an option code or a number. */
  read: (bytes: Uint8Array) => number
  /** Stores a value; touches only the setting's own bits. */
  write: (bytes: Uint8Array, value: number) => void
}

export const hex = (offset: number): string => `0x${offset.toString(16).toUpperCase().padStart(3, '0')}`

/** Options stored as their index in the menu. */
export const indexed = (labels: readonly Label[]): MenuValues => ({
  kind: 'options',
  options: labels.map((label, code) => ({ code, label })),
})

/** Options with codes of their own. */
export const options = (list: readonly (readonly [number, Label])[]): MenuValues => ({
  kind: 'options',
  options: list.map(([code, label]) => ({ code, label })),
})

/** Consecutive codes, from `first`, each a step more than the one before. */
export const steps = (first: number, last: number, unit: string, step = 1, start = first * step): [number, string][] =>
  Array.from({ length: last - first + 1 }, (_, i) => [first + i, `${start + i * step}${unit}`])
/** Options after OFF, which is code 0. */
export const orOff = (list: [number, string][]): MenuValues => options([[0, 'OFF'], ...list])

export const ON_OFF = indexed(['OFF', 'ON'])

export interface Place {
  where: string
  read: (bytes: Uint8Array) => number
  write: (bytes: Uint8Array, value: number) => void
}

/** `width` bits starting at bit `shift` of a byte; a whole byte by default. */
export const bits = (offset: number, shift = 0, width = 8): Place => {
  const mask = ((1 << width) - 1) << shift
  return {
    where: width === 8 ? hex(offset) : width === 1 ? `${hex(offset)} bit ${shift}` : `${hex(offset)} bits ${shift + width - 1}-${shift}`,
    read: (bytes) => ((bytes[offset] ?? 0) & mask) >> shift,
    write: (bytes, value) => {
      bytes[offset] = ((bytes[offset] ?? 0) & ~mask & 0xff) | ((value << shift) & mask)
    },
  }
}

/** A number stored with an offset: stored = value + delta. */
export const shifted = (place: Place, delta: number): Place => ({
  where: place.where,
  read: (bytes) => place.read(bytes) - delta,
  write: (bytes, value) => place.write(bytes, value + delta),
})

export const setting = (
  id: string,
  group: string,
  label: string,
  place: Place,
  values: MenuValues,
  note?: string,
): MenuSetting => ({ id, group, label, values, ...place, ...(note === undefined ? {} : { note }) })

/** True when a value may be stored: a known option, or a number in range. */
export const isAllowed = (s: MenuSetting, value: number): boolean =>
  s.values.kind === 'options'
    ? s.values.options.some((o) => o.code === value)
    : Number.isInteger(value) && value >= s.values.min && value <= s.values.max

/** The name of a stored value. */
export const valueLabel = (s: MenuSetting, value: number): Label =>
  s.values.kind === 'options'
    ? (s.values.options.find((o) => o.code === value)?.label ?? unknownCode(value))
    : `${value}${s.values.unit ? ` ${s.values.unit}` : ''}`
