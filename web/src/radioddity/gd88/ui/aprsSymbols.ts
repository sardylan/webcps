// The symbols of APRS (aprs.org/symbols/symbolsX.txt): a table and a character. The alternate table has a
// letter or a digit instead of its own character when that is drawn over the symbol.
//
// The pictures are the ones of aprs.fi, by OH7LZB (github.com/hessu/aprs-symbols): 16 on each line, 48 pixels
// each, in the order of the characters from "!".

import alternate from './aprs-alternate.png'
import primary from './aprs-primary.png'

export const SHEETS = { primary, alternate }
export type SymbolTable = keyof typeof SHEETS
export const TABLE_CHARACTERS: Readonly<Record<SymbolTable, string>> = { primary: '/', alternate: '\\' }

/** The ones with a picture; the others have no meaning yet. */
export const SYMBOLS: Readonly<Record<SymbolTable, readonly string[]>> = {
  primary: [...'!#$%&\'()*+,-./0123456789:;<=>?@ABCEFGHIKLMNOPRSTUVWXYZ[\\]^_`abcdefghijklmnopqrstuvwxyz'],
  alternate: [...'!#$&\'()*+,-./09:;<>?@ABCDEFGHIJKLNOPQRSTUVWX[^_`abcdefghijkmnoprstuvwyz{'],
}
export const OVERLAYS = [...'0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ']

/** The table a character stands for, or null for none. */
export const tableOf = (character: string): SymbolTable | null =>
  character === TABLE_CHARACTERS.primary ? 'primary' : character === TABLE_CHARACTERS.alternate || OVERLAYS.includes(character) ? 'alternate' : null

/** The column and line of a symbol in its sheet, from 0. */
export const placeOf = (symbol: string): [column: number, line: number] => {
  const index = symbol.charCodeAt(0) - 0x21
  return [index % 16, Math.floor(index / 16)]
}
