// Settings of a radio shown as one form: the ones chosen from a list or typed as a number (menu.ts), and the ones
// typed as text. Shared by the radios that keep them in one image; each lists its own (<brand>/<radio>/codec/).

import { isAllowed, type MenuSetting } from './menu'
import { fail, message, ok, type Label, type Message, type Result } from './result'

/** A setting typed as text. */
export interface TextSetting {
  id: string
  label: Label
  hint?: Message
  offset: number
  length: number
  /** From one of its bytes to the next, when they are not next to each other. */
  step?: number
  /** The most characters, and the ones it may hold (null drops one). */
  max: number
  character: (c: string) => string | null
  decode: (field: Uint8Array) => string
  encode: (text: string) => Result<ArrayLike<number>>
}

export const decodeText = (field: Uint8Array): string => {
  const end = field.findIndex((b) => b === 0 || b === 0xff)
  return [...(end < 0 ? field : field.subarray(0, end))].map((b) => (b >= 0x20 && b < 0x7f ? String.fromCharCode(b) : '?')).join('')
}

export const printable = (c: string): string | null => (/^[ -~]$/.test(c) ? c : null)
export const callsign = (c: string): string | null => (/^[A-Z0-9]$/.test(c.toUpperCase()) ? c.toUpperCase() : null)
export const aprsSymbol = (c: string): string | null => (/^[!-~]$/.test(c) ? c : null)
export const decimal = (c: string): string | null => (/^[\d.]$/.test(c) ? c : c === ',' ? '.' : null)

/** ASCII characters, with 0 after them up to the end of the field. */
export const asciiText = (id: string, label: Label, offset: number, length: number, max: number, character: TextSetting['character']): TextSetting => ({
  id,
  label,
  hint: message('settings.textHint', { max }),
  offset,
  length,
  max,
  character,
  decode: decodeText,
  encode: (text) =>
    text.length > max
      ? fail('error.nameLength', { max })
      : [...text].every((c) => character(c) === c)
        ? ok(Uint8Array.from({ length }, (_, i) => (i < text.length ? text.charCodeAt(i) : 0)))
        : fail('error.nameCharacter'),
})

/** Settings shown and saved together. */
export interface SettingsSet {
  menu: readonly MenuSetting[]
  texts: readonly TextSetting[]
}

/** The values as typed, by setting id: an option code, a number or a text. */
export type SettingsForm = Record<string, string>
/** By setting id; the ones of a menu setting are `menu.<id>`. */
export type SettingsErrors = Partial<Record<string, Message>>

/** The bytes of a text setting: a copy. */
export const fieldOf = (bytes: Uint8Array, { offset, length, step = 1 }: TextSetting): Uint8Array =>
  Uint8Array.from({ length }, (_, i) => bytes[offset + i * step] ?? 0)
export const writeField = (bytes: Uint8Array, { offset, step = 1 }: TextSetting, field: ArrayLike<number>): void =>
  Array.from(field).forEach((byte, i) => (bytes[offset + i * step] = byte))

export const readForm = (bytes: Uint8Array, { menu, texts }: SettingsSet): SettingsForm =>
  Object.fromEntries([...menu.map((s) => [s.id, String(s.read(bytes))]), ...texts.map((s) => [s.id, s.decode(fieldOf(bytes, s))])])

/** A copy with the settings that differ from the stored ones; the same bytes when one is not valid. */
export const saveForm = (stored: Uint8Array, set: SettingsSet, form: SettingsForm): { bytes: Uint8Array; errors: SettingsErrors } => {
  const before = readForm(stored, set)
  const bytes = stored.slice()
  const errors: SettingsErrors = {}
  for (const s of set.menu.filter(({ id }) => form[id] !== before[id])) {
    const text = form[s.id] ?? ''
    const value = /^\d+$/.test(text) ? Number(text) : Number.NaN
    if (isAllowed(s, value)) {
      s.write(bytes, value)
    } else {
      errors[`menu.${s.id}`] = s.values.kind === 'number' ? message('error.range', { min: s.values.min, max: s.values.max }) : message('error.option')
    }
  }
  for (const s of set.texts.filter(({ id }) => form[id] !== before[id])) {
    const field = s.encode(form[s.id] ?? '')
    if (field.ok) {
      writeField(bytes, s, field.value)
    } else {
      errors[s.id] = field.error
    }
  }
  return { bytes: Object.keys(errors).length > 0 ? stored : bytes, errors }
}
