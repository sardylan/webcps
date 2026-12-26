import { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react'
import type { Message } from '../../../codec/result'
import { textOf, tr } from '../../../i18n'
import { ConfirmDialog } from '../../../ui/ConfirmDialog'
import { downloadFile } from '../../../ui/download'
import { filteredInput, fitText } from '../../../ui/fields'
import {
  countriesOf,
  findRadioIds,
  MAX_RADIO_IDS,
  OLD_MAX_RADIO_IDS,
  parseRadioIds,
  putRadioId,
  radioIdsFile,
  TEXT_FIELDS,
  type RadioId,
} from '../codec/radioIds'

const SOURCE = 'https://radioid.net/static/user.csv'
const FILE_NAME = 'radio-ids.csv'
const PAGE = 100
const NEW: RadioId = { dmrId: 0, callsign: '', firstName: '', lastName: '', city: '', state: '', country: '' }

interface Kept {
  list: readonly RadioId[]
  unsaved: boolean
}

const warn = (e: BeforeUnloadEvent) => e.preventDefault()

/** The list is not in the radio's image: it is kept here while another tab of the editor is open. */
let kept: Kept = { list: [], unsaved: false }
const keep = (next: Kept): Kept => {
  kept = next
  // Leaving the page loses the changes, from whichever tab.
  if (next.unsaved) {
    window.addEventListener('beforeunload', warn)
  } else {
    window.removeEventListener('beforeunload', warn)
  }
  return next
}

const digit = (c: string): string | null => (/^\d$/.test(c) ? c : null)

interface EntryProps {
  /** The entry to change, or null for a new one. */
  entry: RadioId | null
  onSave: (entry: RadioId) => Message | null
  onClose: () => void
}

function EntryDialog({ entry, onSave, onClose }: EntryProps) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [typed, setTyped] = useState(entry ?? NEW)
  const [dmrId, setDmrId] = useState(entry ? String(entry.dmrId) : '')
  const [error, setError] = useState<Message | null>(null)

  useEffect(() => {
    dialog.current?.showModal()
  }, [])

  return (
    <dialog ref={dialog} className="editor" onClose={onClose} aria-labelledby="radio-id-title">
      <form
        method="dialog"
        onSubmit={(e) => {
          e.preventDefault()
          setError(onSave({ ...typed, dmrId: dmrId === '' ? Number.NaN : Number(dmrId) }))
        }}
      >
        <header>
          <h2 id="radio-id-title">{entry ? tr('radioddity/gd88:ids.edit', { id: entry.dmrId }) : tr('radioddity/gd88:ids.addTitle')}</h2>
        </header>
        <div className="fields">
          <label>
            {tr('radioddity/gd88:contacts.dmrId')}
            <input
              value={dmrId}
              inputMode="numeric"
              autoComplete="off"
              aria-invalid={error !== null}
              onChange={filteredInput((text, caret) => fitText(text, caret, digit, 8), setDmrId)}
            />
            {error && (
              <span className="field-error" role="alert">
                {textOf(error)}
              </span>
            )}
          </label>
          {TEXT_FIELDS.map((field) => (
            <label key={field}>
              {tr(`radioddity/gd88:ids.${field}`)}
              <input
                value={typed[field]}
                required={field === 'callsign'}
                spellCheck={false}
                autoComplete="off"
                onChange={(e) => setTyped({ ...typed, [field]: e.target.value })}
              />
            </label>
          ))}
        </div>
        <footer>
          <button type="button" onClick={onClose}>
            {tr('channel.cancel')}
          </button>
          <button type="submit" className="primary">
            {tr('channel.save')}
          </button>
        </footer>
      </form>
    </dialog>
  )
}

/** Something that loses entries, waiting for the user's confirmation. */
interface Asked {
  title: string
  text: string
  confirm: string
  go: () => void
}

/** The list of the radio IDs of all DMR users: opened from a CSV file, changed, and saved as one. */
export function RadioIdsPanel() {
  const [{ list, unsaved }, setKept] = useState(kept)
  const [typedSearch, setSearch] = useState('')
  const search = useDeferredValue(typedSearch)
  const [chosen, setChosen] = useState<ReadonlySet<string>>(new Set())
  const [page, setPage] = useState(0)
  const [editing, setEditing] = useState<RadioId | 'new' | null>(null)
  const [asked, setAsked] = useState<Asked | null>(null)
  const [notice, setNotice] = useState<{ error: boolean; text: Message } | null>(null)

  const countries = useMemo(() => countriesOf(list), [list])
  const found = useMemo(() => findRadioIds(list, search, chosen), [list, search, chosen])
  const pages = Math.max(1, Math.ceil(found.length / PAGE))
  const current = Math.min(page, pages - 1)
  const filtered = search.trim() !== '' || chosen.size > 0

  const store = (next: Kept) => setKept(keep(next))
  const clearFilter = () => {
    setSearch('')
    setChosen(new Set())
    setPage(0)
  }
  const change = (next: readonly RadioId[]) => {
    store({ list: next, unsaved: true })
    setNotice(null)
  }

  const open = async (file: File) => {
    const result = parseRadioIds(await file.text())
    if (result.ok) {
      store({ list: result.value.list, unsaved: false })
      clearFilter()
      setNotice({ error: false, text: { key: 'radioddity/gd88:ids.opened', values: { file: file.name, skipped: result.value.skipped } } })
    } else {
      setNotice({ error: true, text: result.error })
    }
  }
  const askOpen = (file: File) => {
    if (unsaved) {
      setAsked({
        title: tr('discard.title'),
        text: tr('radioddity/gd88:ids.openText'),
        confirm: tr('discard.discard'),
        go: () => void open(file),
      })
    } else {
      void open(file)
    }
  }
  const save = () => {
    downloadFile(FILE_NAME, radioIdsFile(list))
    store({ list, unsaved: false })
  }
  /** Keeps or removes the entries found, once the user confirms. */
  const askBulk = (keeping: boolean) => {
    const inFound = new Set(found)
    const next = keeping ? found : list.filter((entry) => !inFound.has(entry))
    setAsked({
      title: tr(keeping ? 'radioddity/gd88:ids.keepTitle' : 'radioddity/gd88:ids.removeTitle', { count: found.length }),
      text: tr('radioddity/gd88:ids.bulkText', { removed: list.length - next.length, left: next.length }),
      confirm: tr(keeping ? 'radioddity/gd88:ids.keep' : 'radioddity/gd88:zones.remove'),
      go: () => {
        change(next)
        clearFilter()
      },
    })
  }

  return (
    <div className="radio-ids">
      <p>{tr('radioddity/gd88:ids.about')}</p>
      <p>
        <a href={SOURCE} target="_blank" rel="noreferrer">
          {tr('radioddity/gd88:ids.download')}
        </a>{' '}
        {tr('radioddity/gd88:ids.downloadHint')}
      </p>
      <p className="hint note">{tr('radioddity/gd88:ids.noWrite')}</p>

      <div className="toolbar">
        <label className="button">
          {tr('radioddity/gd88:ids.open')}
          <input
            type="file"
            accept=".csv"
            hidden
            onChange={(e) => {
              const file = e.target.files?.[0]
              e.target.value = ''
              if (file) {
                askOpen(file)
              }
            }}
          />
        </label>
        <button type="button" className={unsaved ? 'primary' : ''} disabled={list.length === 0} onClick={save}>
          {tr('radioddity/gd88:ids.save')}
        </button>
        <button type="button" onClick={() => setEditing('new')}>
          {tr('radioddity/gd88:ids.add')}
        </button>
        <p className="count-line">
          {tr('radioddity/gd88:ids.total', { count: list.length })}
          {unsaved && ` · ${tr('radioddity/gd88:ids.unsaved')}`}
        </p>
      </div>

      {notice && (
        <p className={`notice ${notice.error ? 'error' : 'info'}`} role={notice.error ? 'alert' : 'status'}>
          {textOf(notice.text)}
        </p>
      )}
      {list.length > OLD_MAX_RADIO_IDS && (
        <p className="hint note">
          {list.length > MAX_RADIO_IDS
            ? tr('radioddity/gd88:ids.tooMany', { max: MAX_RADIO_IDS })
            : tr('radioddity/gd88:ids.newFirmware', { max: OLD_MAX_RADIO_IDS, more: MAX_RADIO_IDS })}
        </p>
      )}

      {list.length > 0 && (
        <>
          <div className="toolbar">
            <label className="grow">
              {tr('editor.search')}
              <input
                type="search"
                value={typedSearch}
                placeholder={tr('radioddity/gd88:ids.searchHint')}
                onChange={(e) => {
                  setSearch(e.target.value)
                  setPage(0)
                }}
              />
            </label>
            <button type="button" disabled={!filtered || found.length === 0} onClick={() => askBulk(true)}>
              {tr('radioddity/gd88:ids.keepFound')}
            </button>
            <button type="button" disabled={!filtered || found.length === 0} onClick={() => askBulk(false)}>
              {tr('radioddity/gd88:ids.removeFound')}
            </button>
          </div>
          <details>
            <summary>{tr('radioddity/gd88:ids.countries', { chosen: chosen.size, total: countries.length })}</summary>
            <div className="countries">
              {countries.map(([country, count]) => (
                <label key={country}>
                  <input
                    type="checkbox"
                    checked={chosen.has(country)}
                    onChange={(e) => {
                      const next = new Set(chosen)
                      if (e.target.checked) {
                        next.add(country)
                      } else {
                        next.delete(country)
                      }
                      setChosen(next)
                      setPage(0)
                    }}
                  />
                  {country || tr('radioddity/gd88:ids.noCountry')} <span className="muted">{tr('radioddity/gd88:ids.number', { count })}</span>
                </label>
              ))}
            </div>
          </details>

          <table className="channels">
            <thead>
              <tr>
                <th scope="col">{tr('radioddity/gd88:contacts.dmrId')}</th>
                {TEXT_FIELDS.map((field) => (
                  <th key={field} scope="col">
                    {tr(`radioddity/gd88:ids.${field}`)}
                  </th>
                ))}
                <th scope="col">{tr('channels.actions')}</th>
              </tr>
            </thead>
            <tbody>
              {found.slice(current * PAGE, (current + 1) * PAGE).map((entry) => (
                <tr key={entry.dmrId}>
                  <th scope="row">
                    <button type="button" className="link" title={tr('radioddity/gd88:ids.edit', { id: entry.dmrId })} onClick={() => setEditing(entry)}>
                      {entry.dmrId}
                    </button>
                  </th>
                  {TEXT_FIELDS.map((field) => (
                    <td key={field}>{entry[field]}</td>
                  ))}
                  <td>
                    <span className="row-actions">
                      <button
                        type="button"
                        title={tr('radioddity/gd88:ids.removeOne', { id: entry.dmrId })}
                        aria-label={tr('radioddity/gd88:ids.removeOne', { id: entry.dmrId })}
                        onClick={() => change(list.filter((other) => other !== entry))}
                      >
                        ×
                      </button>
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="toolbar below">
            <button type="button" disabled={current === 0} onClick={() => setPage(current - 1)}>
              {tr('radioddity/gd88:ids.previous')}
            </button>
            <button type="button" disabled={current >= pages - 1} onClick={() => setPage(current + 1)}>
              {tr('radioddity/gd88:ids.next')}
            </button>
            <p className="count-line">{tr('radioddity/gd88:ids.page', { page: current + 1, pages, found: found.length })}</p>
          </div>
        </>
      )}

      {editing !== null && (
        <EntryDialog
          entry={editing === 'new' ? null : editing}
          onSave={(entry) => {
            const result = putRadioId(list, entry, editing === 'new' ? null : editing.dmrId)
            if (!result.ok) {
              return result.error
            }
            change(result.value)
            setEditing(null)
            return null
          }}
          onClose={() => setEditing(null)}
        />
      )}

      {asked && (
        <ConfirmDialog
          title={asked.title}
          confirm={asked.confirm}
          cancel={tr('channel.cancel')}
          onConfirm={() => {
            setAsked(null)
            asked.go()
          }}
          onCancel={() => setAsked(null)}
        >
          <p>{asked.text}</p>
        </ConfirmDialog>
      )}
    </div>
  )
}
