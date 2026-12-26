import { useEffect, useRef, useState } from 'react'
import { tr } from '../../../i18n'
import { OVERLAYS, placeOf, SHEETS, SYMBOLS, TABLE_CHARACTERS, tableOf, type SymbolTable } from './aprsSymbols'

const TABLES: readonly SymbolTable[] = ['primary', 'alternate']
const nameOf = (table: SymbolTable, symbol: string): string => tr(`radioddity/gd88:aprs.names.${table}.c${symbol.charCodeAt(0)}`)

/** The picture of a symbol; `character` is its table's, or the overlay drawn over it. */
function Picture({ character, symbol }: { character: string; symbol: string }) {
  const table = tableOf(character) ?? 'primary'
  const [column, line] = placeOf(symbol)
  return (
    <span
      className="aprs-symbol"
      aria-hidden="true"
      style={{ backgroundImage: `url("${SHEETS[table]}")`, backgroundPosition: `${(column * 100) / 15}% ${(line * 100) / 5}%` }}
    >
      {character !== TABLE_CHARACTERS[table] && character}
    </span>
  )
}

/** The symbol typed in, by picture and name, and the button that opens the dialog. */
export function AprsSymbolField({ character, symbol, onChoose }: { character: string; symbol: string; onChoose: () => void }) {
  const table = tableOf(character)
  return (
    <div className="aprs-chosen">
      {table && SYMBOLS[table].includes(symbol) ? (
        <>
          <Picture character={character} symbol={symbol} />
          <span>{nameOf(table, symbol)}</span>
        </>
      ) : (
        <span className="muted">{tr('radioddity/gd88:aprs.none')}</span>
      )}
      <button type="button" onClick={onChoose}>
        {tr('radioddity/gd88:aprs.choose')}
      </button>
    </div>
  )
}

interface Props {
  character: string
  symbol: string
  onChoose: (character: string, symbol: string) => void
  onClose: () => void
}

/** Chooses an APRS symbol: its table, then its picture. */
export function AprsSymbolDialog({ character, symbol, onChoose, onClose }: Props) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [table, setTable] = useState<SymbolTable>(tableOf(character) ?? 'primary')
  const [overlay, setOverlay] = useState(OVERLAYS.includes(character) ? character : '')
  const chosen = table === 'alternate' && overlay !== '' ? overlay : TABLE_CHARACTERS[table]

  useEffect(() => {
    dialog.current?.showModal()
    dialog.current?.querySelector('[aria-pressed="true"]')?.scrollIntoView({ block: 'center' })
  }, [])

  return (
    <dialog ref={dialog} className="editor aprs" onClose={onClose} aria-labelledby="aprs-title">
      <form method="dialog">
        <header>
          <h2 id="aprs-title">{tr('radioddity/gd88:aprs.title')}</h2>
        </header>
        <fieldset>
          <legend>{tr('radioddity/gd88:aprs.table')}</legend>
          <div className="toolbar">
            {TABLES.map((t) => (
              <label key={t} className="choice">
                <input type="radio" name="aprs-table" checked={t === table} onChange={() => setTable(t)} />
                {tr(`radioddity/gd88:aprs.${t}`)} <code>{TABLE_CHARACTERS[t]}</code>
              </label>
            ))}
            {table === 'alternate' && (
              <label className="choice" title={tr('radioddity/gd88:aprs.overlayHint')}>
                {tr('radioddity/gd88:aprs.overlay')}
                <select value={overlay} onChange={(e) => setOverlay(e.target.value)}>
                  <option value="">{tr('radioddity/gd88:aprs.noOverlay')}</option>
                  {OVERLAYS.map((o) => (
                    <option key={o}>{o}</option>
                  ))}
                </select>
              </label>
            )}
          </div>
        </fieldset>
        <fieldset>
          <legend>{tr('radioddity/gd88:aprs.pick')}</legend>
          <div key={table} className="aprs-symbols">
            {SYMBOLS[table].map((s) => (
              <button
                key={s}
                type="button"
                aria-pressed={s === symbol && chosen === character}
                onClick={() => {
                  onChoose(chosen, s)
                  dialog.current?.close()
                }}
              >
                <Picture character={chosen} symbol={s} />
                <span>{nameOf(table, s)}</span>
                <code>{chosen + s}</code>
              </button>
            ))}
          </div>
        </fieldset>
        <footer>
          <span className="hint">
            {tr('radioddity/gd88:aprs.credit')}{' '}
            <a href="https://github.com/hessu/aprs-symbols" target="_blank" rel="noreferrer">
              aprs.fi, OH7LZB
            </a>
          </span>
          <button type="submit">{tr('channel.cancel')}</button>
        </footer>
      </form>
    </dialog>
  )
}
