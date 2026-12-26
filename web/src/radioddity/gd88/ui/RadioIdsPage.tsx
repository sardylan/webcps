import { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react'
import { message, type Message } from '../../../codec/result'
import { textOf, tr } from '../../../i18n'
import { browserSerialSupport } from '../../../serial/support'
import { ConfirmDialog } from '../../../ui/ConfirmDialog'
import { downloadFile } from '../../../ui/download'
import { filteredInput, fitText } from '../../../ui/fields'
import { OpenFileIcon, ReadRadioIcon, SaveFileIcon, WriteRadioIcon } from '../../../ui/icons'
import { LanguageSwitch } from '../../../ui/LanguageSwitch'
import type { CableGuide } from '../../../ui/model'
import { RadioDialog, type RadioDirection } from '../../../ui/RadioDialog'
import { SiteFooter } from '../../../ui/SiteFooter'
import { SiteTitle } from '../../../ui/SiteTitle'
import {
  countriesOf,
  decodeRadioIds,
  encodeRadioIds,
  ENTRY_LENGTH,
  findRadioIds,
  MAX_RADIO_IDS,
  OLD_MAX_RADIO_IDS,
  parseRadioIds,
  putRadioId,
  radioIdsFile,
  TEXT_FIELDS,
  type RadioId,
} from '../codec/radioIds'
import { readRadioIds, writeRadioIds } from '../serial/radio'
import { LIST_SPACE } from '../serial/radioIds'

const FILE_NAME = 'GD88-radio-ids.csv'
const PAGE = 100
const NEW: RadioId = { dmrId: 0, callsign: '', name: '', city: '', state: '', country: '' }

const GUIDE: CableGuide = {
  windowsDriver: 'radioddity:windowsDriver',
  connect: 'radioddity/gd88:guide.connect',
  prepare: 'radioddity/gd88:guide.prepare',
  startRead: 'radioddity/gd88:ids.startRead',
  startWrite: 'radioddity/gd88:ids.startWrite',
  writeWarning: 'radioddity/gd88:ids.writeWarning',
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

/** The page of the list of all radio IDs: read from the radio or a CSV file, changed, and written or saved. */
export function RadioIdsPage() {
  const [list, setList] = useState<readonly RadioId[]>([])
  /** The list has changes that are neither in a file nor in the radio. */
  const [unsaved, setUnsaved] = useState(false)
  const [radio, setRadio] = useState<RadioDirection | null>(null)
  const serial = useMemo(() => browserSerialSupport(), [])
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
  const pageTitle = `${tr('radioddity/gd88:ids.heading')} · WebCPS`
  useEffect(() => {
    document.title = pageTitle
  }, [pageTitle])

  // Leaving the page loses the changes, or stops a transfer of hours.
  const busy = unsaved || radio !== null
  useEffect(() => {
    if (!busy) {
      return undefined
    }
    const warn = (e: BeforeUnloadEvent) => e.preventDefault()
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [busy])

  const filtered = search.trim() !== '' || chosen.size > 0

  const clearFilter = () => {
    setSearch('')
    setChosen(new Set())
    setPage(0)
  }
  const change = (next: readonly RadioId[]) => {
    setList(next)
    setUnsaved(true)
    setNotice(null)
  }

  /** Shows another list, from a file or from the radio. */
  const show = (next: readonly RadioId[], text: Message) => {
    setList(next)
    setUnsaved(false)
    clearFilter()
    setNotice({ error: false, text })
  }
  /** Does something that loses the changes, once the user confirms when there are any. */
  const discarding = (go: () => void) => {
    if (unsaved) {
      setAsked({ title: tr('discard.title'), text: tr('radioddity/gd88:ids.leave'), confirm: tr('discard.discard'), go })
    } else {
      go()
    }
  }
  const importFile = async (file: File) => {
    const result = parseRadioIds(await file.text())
    if (result.ok) {
      show(result.value.list, message('radioddity/gd88:ids.opened', { file: file.name, skipped: result.value.skipped }))
    } else {
      setNotice({ error: true, text: result.error })
    }
  }
  const exportFile = () => {
    downloadFile(FILE_NAME, radioIdsFile(list))
    setUnsaved(false)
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
    <div className="app">
      <header className="topbar">
        <div className="title">
          <SiteTitle root="../" />
          <a className="button" href="gd88" title={tr('radioddity/gd88:ids.back')}>
            ← {tr('radioddity/gd88:ids.backLink')}
          </a>
          <h1>{tr('radioddity/gd88:ids.heading')}</h1>
        </div>
        <div className="actions">
          <div className="group" role="group" aria-label={tr('editor.fileGroup')}>
            <span className="group-label">{tr('editor.file')}</span>
            <label className="button" title={tr('radioddity/gd88:ids.importTitle')}>
              <OpenFileIcon />
              {tr('radioddity/gd88:ids.import')}
              <input
                type="file"
                accept=".csv"
                hidden
                onChange={(e) => {
                  const file = e.target.files?.[0]
                  e.target.value = ''
                  if (file) {
                    discarding(() => void importFile(file))
                  }
                }}
              />
            </label>
            <button
              type="button"
              className="primary"
              disabled={list.length === 0}
              title={tr('radioddity/gd88:ids.exportTitle')}
              onClick={exportFile}
            >
              <SaveFileIcon />
              {tr('radioddity/gd88:ids.export')}
            </button>
          </div>
          {serial.available && (
            <div className="group" role="group" aria-label={tr('editor.radioGroup')}>
              <span className="group-label">{tr('editor.radio')}</span>
              <button type="button" title={tr('radioddity/gd88:ids.readTitle')} onClick={() => discarding(() => setRadio('read'))}>
                <ReadRadioIcon />
                {tr('editor.read')}
              </button>
              <button
                type="button"
                disabled={list.length === 0 || list.length > MAX_RADIO_IDS}
                title={tr(list.length === 0 ? 'radioddity/gd88:ids.empty' : 'radioddity/gd88:ids.writeTitle')}
                onClick={() => setRadio('write')}
              >
                <WriteRadioIcon />
                {tr('editor.write')}
              </button>
            </div>
          )}
        </div>
        <LanguageSwitch />
      </header>

      {notice && (
        <p className={`notice ${notice.error ? 'error' : 'info'}`} role={notice.error ? 'alert' : 'status'}>
          {textOf(notice.text)}
        </p>
      )}

      <main>
        <p>{tr('radioddity/gd88:ids.about')}</p>
        {serial.available ? (
          <p className="hint note">{tr('radioddity/gd88:ids.slow')}</p>
        ) : (
          <p className="muted" title={serial.hint && tr(serial.hint)}>
            {tr(serial.reason)}
          </p>
        )}

        <div className="toolbar">
          <button type="button" onClick={() => setEditing('new')}>
            {tr('radioddity/gd88:ids.add')}
          </button>
          <p className="count-line">
            {tr('radioddity/gd88:ids.total', { count: list.length })}
            {unsaved && ` · ${tr('radioddity/gd88:ids.unsaved')}`}
          </p>
        </div>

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

      </main>

      {radio === 'read' && (
        <RadioDialog
          direction="read"
          transfer={{ guide: GUIDE, transferSize: LIST_SPACE, read: readRadioIds, write: () => Promise.reject(new Error('not writing')) }}
          onRead={(bytes) => {
            const read = decodeRadioIds(bytes)
            show(read, read.length === 0 ? message('radioddity/gd88:ids.readEmpty') : message('radioddity/gd88:ids.read', { count: read.length }))
            setRadio(null)
          }}
          onClose={() => setRadio(null)}
        />
      )}
      {radio === 'write' && (
        <RadioDialog
          direction="write"
          transfer={{
            guide: GUIDE,
            transferSize: list.length * ENTRY_LENGTH,
            read: () => Promise.reject(new Error('not reading')),
            write: (port, options) => writeRadioIds(port, encodeRadioIds(list), list.length, options),
          }}
          onWritten={() => {
            setUnsaved(false)
            setNotice({ error: false, text: message('radioddity/gd88:ids.written') })
            setRadio(null)
          }}
          onClose={() => setRadio(null)}
        />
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

      <SiteFooter />
    </div>
  )
}
