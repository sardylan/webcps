// Character tables of the FT-70D (doc/analysis/FT70D/ft70d-format.md). Names are stored one byte per
// character and padded with 0xFF.

/** Characters of memory names, bank names and the opening message. */
const NAME_TABLE: ReadonlyMap<number, string> = new Map([
  [32, ' '],
  ...[...'$%'].map((c): [number, string] => [c.charCodeAt(0), c]),
  ...[...'*+,-'].map((c): [number, string] => [c.charCodeAt(0), c]),
  ...[...'/0123456789:'].map((c): [number, string] => [c.charCodeAt(0), c]),
  ...[...'<=>'].map((c): [number, string] => [c.charCodeAt(0), c]),
  ...[...'@ABCDEFGHIJKLMNOPQRSTUVWXYZ[\\]'].map((c): [number, string] => [c.charCodeAt(0), c]),
  [95, '_'],
  ...[...'⊔ΩΔμΣ○※'].map((c, i): [number, string] => [128 + i, c]),
])

const NAME_CODES: ReadonlyMap<string, number> = new Map([...NAME_TABLE].map(([code, c]) => [c, code]))

/** Characters of the digital callsign. */
export const CALLSIGN_CHARACTERS = /^[A-Z0-9/-]$/

/** The radio shows only this many characters of a name or of the opening message (checked on a radio). */
export const NAME_LENGTH = 6
/** Bytes a name takes in the memory: a longer one already stored is read whole. */
export const NAME_FIELD = 16
export const CALLSIGN_LENGTH = 10
const PAD = 0xff

/** Every character a name may hold, in table order, for the editor's hint. */
export const NAME_CHARACTERS = [...NAME_TABLE.values()].join('')

/** A character a name may hold; lower-case letters are upper-cased first. */
export const nameCharacter = (c: string): string | null => {
  const upper = c >= 'a' && c <= 'z' ? c.toUpperCase() : c
  return NAME_CODES.has(upper) ? upper : null
}

/** Reads a name field: padding dropped; `exact` is false when a byte is not in the table. */
export const decodeName = (field: Uint8Array): { text: string; exact: boolean } => {
  let exact = true
  const text = [...field]
    .filter((b) => b !== PAD && b !== 0)
    .map((b) => {
      const c = NAME_TABLE.get(b)
      if (c === undefined) {
        exact = false
        return '?'
      }
      return c
    })
    .join('')
  return { text: text.replace(/ +$/, ''), exact }
}

/** Writes a name of allowed characters, padded with 0xFF to `length` bytes. */
export const encodeName = (text: string, length = NAME_FIELD): Uint8Array => {
  const out = new Uint8Array(length).fill(PAD)
  ;[...text].slice(0, length).forEach((c, i) => {
    out[i] = NAME_CODES.get(c) ?? PAD
  })
  return out
}

/** Characters of the DTMF memories by code; the password uses all of them but the last. */
const DTMF_TABLE = '0123456789ABCD*#-'
export const DTMF_LENGTH = 16
export const PASSWORD_LENGTH = 4

/** A character a DTMF memory may hold; lower-case letters are upper-cased first. */
export const dtmfCharacter = (c: string): string | null => {
  const upper = c >= 'a' && c <= 'd' ? c.toUpperCase() : c
  return DTMF_TABLE.includes(upper) ? upper : null
}

/** A character the password may hold. */
export const passwordCharacter = (c: string): string | null => (c === '-' ? null : dtmfCharacter(c))

/** Reads a DTMF memory or the password: one code per byte, padded with 0xFF; an unknown code is "?". */
export const decodeDtmf = (field: Uint8Array): string =>
  [...field]
    .filter((b) => b !== PAD)
    .map((b) => DTMF_TABLE[b] ?? '?')
    .join('')

/** Writes a DTMF memory or the password of allowed characters, padded with 0xFF to `length` bytes. */
export const encodeDtmf = (text: string, length: number): Uint8Array => {
  const out = new Uint8Array(length).fill(PAD)
  ;[...text].slice(0, length).forEach((c, i) => {
    out[i] = DTMF_TABLE.indexOf(c)
  })
  return out
}

/** Reads the digital callsign (ASCII letters, digits, "/" and "-", padded with 0xFF). */
export const decodeCallsign = (field: Uint8Array): string =>
  [...field]
    .filter((b) => b !== PAD && b !== 0)
    .map((b) => String.fromCharCode(b))
    .join('')

export const encodeCallsign = (text: string): Uint8Array => {
  const out = new Uint8Array(CALLSIGN_LENGTH).fill(PAD)
  ;[...text].slice(0, CALLSIGN_LENGTH).forEach((c, i) => {
    out[i] = c.charCodeAt(0)
  })
  return out
}
