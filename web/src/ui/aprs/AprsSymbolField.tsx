import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { tr } from '../../i18n'
import { OVERLAYS, pictureOf, SYMBOLS, TABLE_CHARACTERS, tableOf, type SymbolTable } from './symbols'

const TABLES: readonly SymbolTable[] = ['primary', 'alternate']
const nameOf = (table: SymbolTable, symbol: string): string => tr(`aprs.names.${table}.c${symbol.charCodeAt(0)}`)

/** The picture of a symbol; `character` is its table's, or the overlay drawn over it. */
function Picture({ table, character, symbol }: { table: SymbolTable; character: string; symbol: string }) {
  return (
    <span className="aprs-symbol" aria-hidden="true">
      <img src={pictureOf(table, symbol)} alt="" />
      {character !== TABLE_CHARACTERS[table] && <span>{character}</span>}
    </span>
  )
}

interface FieldProps {
  /** The table's character, or the overlay. */
  character: string
  symbol: string
  onChoose: (character: string, symbol: string) => void
}

/** Goes with the text boxes of an APRS symbol: its picture and name, and a button to choose another. */
export function AprsSymbolField({ character, symbol, onChoose }: FieldProps) {
  const [choosing, setChoosing] = useState(false)
  const table = tableOf(character)
  return (
    <div className="aprs-chosen">
      {table && SYMBOLS[table].includes(symbol) ? (
        <>
          <Picture table={table} character={character} symbol={symbol} />
          <span>{nameOf(table, symbol)}</span>
        </>
      ) : (
        <span className="muted">{tr('aprs.none')}</span>
      )}
      <button type="button" onClick={() => setChoosing(true)}>
        {tr('aprs.choose')}
      </button>
      {/* Out of the panel's form, and of its styles. */}
      {choosing &&
        createPortal(<AprsSymbolDialog character={character} symbol={symbol} onChoose={onChoose} onClose={() => setChoosing(false)} />, document.body)}
    </div>
  )
}

/** Chooses an APRS symbol: its table, then its picture. */
function AprsSymbolDialog({ character, symbol, onChoose, onClose }: FieldProps & { onClose: () => void }) {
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
      <div className="content">
        <header>
          <h2 id="aprs-title">{tr('aprs.title')}</h2>
        </header>
        <fieldset>
          <legend>{tr('aprs.table')}</legend>
          <div className="toolbar">
            {TABLES.map((t) => (
              <label key={t} className="choice">
                <input type="radio" name="aprs-table" checked={t === table} onChange={() => setTable(t)} />
                {tr(`aprs.${t}`)} <code>{TABLE_CHARACTERS[t]}</code>
              </label>
            ))}
            {table === 'alternate' && (
              <label className="choice" title={tr('aprs.overlayHint')}>
                {tr('aprs.overlay')}
                <select value={overlay} onChange={(e) => setOverlay(e.target.value)}>
                  <option value="">{tr('aprs.noOverlay')}</option>
                  {OVERLAYS.map((o) => (
                    <option key={o}>{o}</option>
                  ))}
                </select>
              </label>
            )}
          </div>
        </fieldset>
        <fieldset>
          <legend>{tr('aprs.pick')}</legend>
          <div key={table} className="aprs-symbols">
            {SYMBOLS[table].map((s) => (
              <button
                key={s}
                type="button"
                title={`${nameOf(table, s)}  ${chosen}${s}`}
                aria-label={nameOf(table, s)}
                aria-pressed={s === symbol && chosen === character}
                onClick={() => {
                  onChoose(chosen, s)
                  dialog.current?.close()
                }}
              >
                <Picture table={table} character={chosen} symbol={s} />
              </button>
            ))}
          </div>
        </fieldset>
        <footer>
          <span className="hint">
            {tr('aprs.credit')}{' '}
            <a href="https://github.com/hessu/aprs-symbols" target="_blank" rel="noreferrer">
              aprs.fi, OH7LZB
            </a>
          </span>
          <button type="button" onClick={() => dialog.current?.close()}>{tr('channel.cancel')}</button>
        </footer>
      </div>
    </dialog>
  )
}
