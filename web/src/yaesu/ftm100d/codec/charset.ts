// Character set of memory channel names (doc/analysis/FTM100D/ftm100d-dat-format.md §4).
// Only the codes confirmed by the sample backups are mapped; names holding other codes
// are shown with a placeholder and kept byte for byte unless the user retypes them.

import { fail, ok, type Result } from '../../../codec/result'

/** Length of a name field, in bytes. */
export const NAME_LENGTH = 8

/** Byte that ends a name and fills the rest of the field. */
export const NAME_PAD = 0xca

/** Shown in place of a code whose character is not known yet. */
export const UNKNOWN_CHAR = '�'

const DIGITS = '0123456789'
const UPPER = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'
const LOWER = 'abcdefghijklmnopqrstuvwxyz'

const CODE_TO_CHAR: ReadonlyMap<number, string> = new Map<number, string>([
  ...[...DIGITS].map((c, i): [number, string] => [i, c]),
  ...[...UPPER].map((c, i): [number, string] => [0x0a + i, c]),
  ...[...LOWER].map((c, i): [number, string] => [0x24 + i, c]),
  [0x4a, '-'],
  [0x64, ' '],
])

const CHAR_TO_CODE: ReadonlyMap<string, number> = new Map(
  [...CODE_TO_CHAR].map(([code, char]): [string, number] => [char, code]),
)

/** Characters a name may hold. */
export const NAME_CHARACTERS = [...CHAR_TO_CODE.keys()].join('')

export interface DecodedName {
  text: string
  /** False when the name holds codes whose character is not known yet. */
  exact: boolean
}

/** Decodes a name field: characters up to the first pad byte. */
export const decodeName = (field: Uint8Array): DecodedName => {
  const end = field.indexOf(NAME_PAD)
  const codes = [...field.subarray(0, end === -1 ? field.length : end)]
  const chars = codes.map((code) => CODE_TO_CHAR.get(code))
  return {
    text: chars.map((c) => c ?? UNKNOWN_CHAR).join(''),
    exact: chars.every((c) => c !== undefined),
  }
}

/** Encodes a name into a full field; trailing spaces are dropped, as the radio stores names. */
export const encodeName = (text: string): Result<Uint8Array> => {
  const trimmed = text.trimEnd()
  const chars = [...trimmed]
  if (chars.length > NAME_LENGTH) {
    return fail(`a name has at most ${NAME_LENGTH} characters`)
  }
  const invalid = chars.filter((c) => !CHAR_TO_CODE.has(c))
  if (invalid.length > 0) {
    return fail(
      `not allowed: ${[...new Set(invalid)].map((c) => `"${c}"`).join(', ')} (letters, digits, "-" and space only)`,
    )
  }
  const field = new Uint8Array(NAME_LENGTH).fill(NAME_PAD)
  field.set(chars.map((c) => CHAR_TO_CODE.get(c) ?? NAME_PAD))
  return ok(field)
}
