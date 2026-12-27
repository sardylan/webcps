// Names: 16 ASCII characters, ended by 0x00 when shorter.

import { message, type Message } from '../../../codec/result'

export const NAME_LENGTH = 16

/** Reads a name; a byte that is not a printable ASCII character is "?". */
export const decodeName = (field: Uint8Array): string => {
  const end = field.findIndex((b) => b === 0 || b === 0xff)
  return [...(end < 0 ? field : field.subarray(0, end))].map((b) => (b >= 0x20 && b < 0x7f ? String.fromCharCode(b) : '?')).join('')
}

/** A field may be longer than a name: the rest is 0 too. */
export const encodeName = (name: string, length = NAME_LENGTH): number[] =>
  Array.from({ length }, (_, i) => (i < name.length ? name.charCodeAt(i) : 0))

/** What is wrong with a name; the one already stored is accepted as it is. */
export const checkName = (name: string, stored?: string): Message | null =>
  name === stored
    ? null
    : name.trim() === ''
      ? message('anytone/d878uvii:error.noName')
      : name.length > NAME_LENGTH
        ? message('error.nameLength', { max: NAME_LENGTH })
        : /^[ -~]*$/.test(name)
          ? null
          : message('error.nameCharacter')

/** The character to keep of one typed in a name, or null. */
export const nameCharacter = (c: string): string | null => (/^[ -~]$/.test(c) ? c : null)
