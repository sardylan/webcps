// Names of channels, zones and contacts: 10 ASCII characters, ended by 0x00 when shorter.

import { message, type Message } from '../../../codec/result'

export const NAME_LENGTH = 10

/** Reads a name; a byte that is not a printable ASCII character is "?". */
export const decodeName = (field: Uint8Array): string => {
  const end = field.findIndex((b) => b === 0 || b === 0xff)
  return [...(end < 0 ? field : field.subarray(0, end))].map((b) => (b >= 0x20 && b < 0x7f ? String.fromCharCode(b) : '?')).join('')
}

export const encodeName = (name: string): Uint8Array =>
  Uint8Array.from({ length: NAME_LENGTH }, (_, i) => (i < name.length ? name.charCodeAt(i) : 0))

/** What is wrong with a name; the one already stored is accepted as it is. */
export const checkName = (name: string, stored?: string): Message | null =>
  name === stored
    ? null
    : name.length > NAME_LENGTH
      ? message('error.nameLength', { max: NAME_LENGTH })
      : /^[ -~]*$/.test(name)
        ? null
        : message('radioddity/gd88:error.nameCharacter')

/** "Zone 3": the first number, from the next place on, that no other one has. */
export const freeName = (prefix: string, names: readonly string[]): string => {
  let number = names.length + 1
  while (names.includes(`${prefix} ${number}`)) {
    number++
  }
  return `${prefix} ${number}`
}
