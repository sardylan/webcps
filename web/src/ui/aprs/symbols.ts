// The symbols of APRS (aprs.org/symbols/symbolsX.txt): a table and a character. The alternate table has a
// letter or a digit instead of its own character when that is drawn over the symbol.
//
// The pictures are the ones of aprs.fi, by OH7LZB (github.com/hessu/aprs-symbols): one file for each symbol,
// named after the code of its character, since "a" and "A" are the same name on some computers.

export type SymbolTable = 'primary' | 'alternate'
export const TABLE_CHARACTERS: Readonly<Record<SymbolTable, string>> = { primary: '/', alternate: '\\' }

/** The ones with a picture; the others have no meaning yet. */
export const SYMBOLS: Readonly<Record<SymbolTable, readonly string[]>> = {
  primary: [...'!#$%&\'()*+,-./0123456789:;<=>?@ABCEFGHIKLMNOPRSTUVWXYZ[\\]^_`abcdefghijklmnopqrstuvwxyz'],
  alternate: [...'!#$&\'()*+,-./09:;<>?@ABCDEFGHIJKLNOPQRSTUVWX[^_`abcdefghijkmnoprstuvwyz{'],
}
export const OVERLAYS = [...'0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ']

/** The addresses of the pictures, by file. */
export const PICTURES = import.meta.glob<string>('./*/*.png', { eager: true, import: 'default' })
export const pictureOf = (table: SymbolTable, symbol: string): string | undefined => PICTURES[`./${table}/${symbol.charCodeAt(0)}.png`]

/** The table a character stands for, or null for none. */
export const tableOf = (character: string): SymbolTable | null =>
  character === TABLE_CHARACTERS.primary ? 'primary' : character === TABLE_CHARACTERS.alternate || OVERLAYS.includes(character) ? 'alternate' : null
