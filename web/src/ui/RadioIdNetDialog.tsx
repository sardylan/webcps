import { useEffect, useMemo, useRef, useState } from 'react'
import { countriesOf, inCountries, limitNote, parseRadioIds, type ListKind, type RadioId } from '../codec/radioIds'
import { message, type Message } from '../codec/result'
import { textOf, tr } from '../i18n'
import { Countries } from './Countries'
import type { TextKey } from './model'
import { Rich } from './Rich'

// RadioID.net does not let the pages of other sites read its files (no CORS headers), so the user downloads it.
const LIST = 'https://radioid.net/static/user.csv'
const POLICY = 'https://radioid.net/api_use_policy'

/** A list made here. */
export interface MadeList {
  list: readonly RadioId[]
  /** Every entry of the file, so that the file is a copy of it. */
  whole: boolean
  kind: ListKind
  text: Message
}

interface Props {
  max: number
  oldMax?: number
  /** The kinds of list to choose from, with the bytes of an entry; missing when the radio has only one or is not written. */
  kinds?: Readonly<Record<ListKind, number>>
  /** How long the cable takes. */
  slow: TextKey
  onMade: (made: MadeList) => void
  onClose: () => void
}

/** Makes the list for the radio from the one of RadioID.net: where to get it, which countries, and which fields. */
export function RadioIdNetDialog({ max, oldMax, kinds, slow, onMade, onClose }: Props) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [reading, setReading] = useState(false)
  const [error, setError] = useState<Message | null>(null)
  const [file, setFile] = useState<{ name: string; list: RadioId[]; skipped: number } | null>(null)
  const [whole, setWhole] = useState(true)
  const [chosen, setChosen] = useState<ReadonlySet<string>>(new Set())
  const [kind, setKind] = useState<ListKind>('full')
  const countries = useMemo(() => countriesOf(file?.list ?? []), [file])
  const list = useMemo(() => (whole ? (file?.list ?? []) : inCountries(file?.list ?? [], chosen)), [file, whole, chosen])
  const note = limitNote(list.length, max, oldMax)

  useEffect(() => {
    dialog.current?.showModal()
  }, [])

  const open = async (opened: File) => {
    setReading(true)
    setError(null)
    setFile(null)
    setChosen(new Set())
    try {
      const result = parseRadioIds(await opened.text())
      if (result.ok) {
        setFile({ name: opened.name, ...result.value })
      } else {
        setError(result.error)
      }
    } catch {
      setError(message('ids.unreadable', { file: opened.name }))
    }
    setReading(false)
  }

  return (
    <dialog ref={dialog} className="editor radio" onClose={onClose} aria-labelledby="radioid-net-title">
      <form
        method="dialog"
        onSubmit={(e) => {
          e.preventDefault()
          if (file && list.length > 0) {
            onMade({ list, whole, kind, text: message('ids.net.made', { file: file.name, count: list.length, skipped: file.skipped }) })
          }
        }}
      >
        <header>
          <h2 id="radioid-net-title">{tr('ids.net.title')}</h2>
        </header>
        <ol className="steps">
          <li>
            <Rich id="ids.net.download" />{' '}
            <a href={LIST} target="_blank" rel="noreferrer">
              {tr('ids.net.link')}
            </a>
            <p className="hint">
              {tr('ids.net.credit')}{' '}
              <a href={POLICY} target="_blank" rel="noreferrer">
                {tr('ids.net.policy')}
              </a>
            </p>
          </li>
          <li>
            <Rich id="ids.net.open" />
            <input
              type="file"
              accept=".csv"
              aria-label={tr('ids.net.file')}
              disabled={reading}
              onChange={(e) => {
                const picked = e.target.files?.[0]
                if (picked) {
                  void open(picked)
                }
              }}
            />
            <p className="hint" role="status">
              {reading && tr('ids.net.reading')}
              {file && tr('ids.net.found', { count: file.list.length, skipped: file.skipped })}
            </p>
            {error && (
              <p className="field-error" role="alert">
                {textOf(error)}
              </p>
            )}
          </li>
          {file && (
            <li>
              <strong id="net-which">{tr('ids.net.which')}</strong>
              <div role="radiogroup" aria-labelledby="net-which">
                <label>
                  <input type="radio" name="which" checked={whole} onChange={() => setWhole(true)} />
                  {tr('ids.net.all')}
                </label>
                <label>
                  <input type="radio" name="which" checked={!whole} onChange={() => setWhole(false)} />
                  {tr('ids.net.some')}
                </label>
              </div>
              {!whole && (
                <>
                  <p className="hint">{tr('ids.countries', { chosen: chosen.size, total: countries.length })}</p>
                  <Countries countries={countries} chosen={chosen} onChange={setChosen} />
                </>
              )}
            </li>
          )}
          {file && kinds && (
            <li>
              <strong id="net-fields">{tr('ids.net.fields')}</strong>
              <div role="radiogroup" aria-labelledby="net-fields">
                {(['full', 'simple'] as const).map((k) => (
                  <label key={k}>
                    <input type="radio" name="fields" checked={kind === k} onChange={() => setKind(k)} />
                    {tr(`ids.kinds.${k}`, { bytes: kinds[k] })}
                  </label>
                ))}
              </div>
              <p className="hint">{tr(slow)}</p>
            </li>
          )}
        </ol>
        {file && (
          <div role="status">
            <strong>{tr('ids.total', { count: list.length })}</strong>
            <p className="hint note">{note ? textOf(note) : tr('ids.net.fits', { max })}</p>
          </div>
        )}
        <footer>
          <button type="button" onClick={onClose}>
            {tr('channel.cancel')}
          </button>
          <button type="submit" className="primary" disabled={list.length === 0}>
            {tr('ids.net.use')}
          </button>
        </footer>
      </form>
    </dialog>
  )
}
