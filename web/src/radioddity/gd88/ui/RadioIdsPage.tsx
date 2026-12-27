import { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react'
import { message, type Message } from '../../../codec/result'
import { textOf, tr } from '../../../i18n'
import { browserSerialSupport } from '../../../serial/support'
import { ConfirmDialog } from '../../../ui/ConfirmDialog'
import { downloadFile } from '../../../ui/download'
import { filteredInput, fitText } from '../../../ui/fields'
import { useItems } from '../../../ui/items'
import type { CableGuide } from '../../../ui/model'
import { RadioDialog, type RadioDirection } from '../../../ui/RadioDialog'
import {
  countriesOf,
  decodeRadioIds,
  ENTRY_LENGTHS,
  findRadioIds,
  MAX_RADIO_IDS,
  OLD_MAX_RADIO_IDS,
  parseRadioIds,
  putRadioId,
  radioIdsFile,
  TEXT_FIELDS,
  type ListKind,
  type RadioId,
} from '../codec/radioIds'
import { readRadioIds, writeRadioIds } from '../serial/radio'
import { LIST_SPACE } from '../serial/radioIds'
import { PartPage, type PartNotice } from './PartPage'

const FILE_NAME = 'GD88-radio-ids.csv'
const PAGE = 100
const KINDS: readonly ListKind[] = ['full', 'simple']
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
  /** How the radio keeps the list: as it was read, or as it will be written. */
  const [kind, setKind] = useState<ListKind>('full')
  /** The list as it was opened or read, and as it was last in a file or in the radio. */
  const [loaded, setLoaded] = useState(list)
  const [saved, setSaved] = useState(list)
  const unsaved = list !== saved
  const [radio, setRadio] = useState<RadioDirection | null>(null)
  const serial = useMemo(() => browserSerialSupport(), [])
  const [typedSearch, setSearch] = useState('')
  const search = useDeferredValue(typedSearch)
  const [chosen, setChosen] = useState<ReadonlySet<string>>(new Set())
  const [page, setPage] = useState(0)
  const [editing, setEditing] = useState<RadioId | 'new' | null>(null)
  const [asked, setAsked] = useState<Asked | null>(null)
  const [notice, setNotice] = useState<PartNotice | null>(null)

  const countries = useMemo(() => countriesOf(list), [list])
  const found = useMemo(() => findRadioIds(list, search, chosen), [list, search, chosen])
  const pages = Math.max(1, Math.ceil(found.length / PAGE))
  const current = Math.min(page, pages - 1)
  const filtered = search.trim() !== '' || chosen.size > 0

  const clearFilter = () => {
    setSearch('')
    setChosen(new Set())
    setPage(0)
  }
  const change = (next: readonly RadioId[]) => {
    setList(next)
    setNotice(null)
  }

  /** Shows another list, from a file or from the radio. */
  const show = (next: readonly RadioId[], text: Message) => {
    setList(next)
    setLoaded(next)
    setSaved(next)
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
    setSaved(list)
  }
  /** Keeps or removes the entries found, once the user confirms. */
  const askBulk = (keeping: boolean) => {
    const inFound = new Set(found)
    const next = keeping ? found : list.filter((entry) => !inFound.has(entry))
    setAsked({
      title: tr(keeping ? 'radioddity/gd88:ids.keepTitle' : 'radioddity/gd88:ids.removeTitle', { count: found.length }),
      text: tr('radioddity/gd88:ids.bulkText', { removed: list.length - next.length, left: next.length }),
      confirm: tr(keeping ? 'radioddity/gd88:ids.keep' : 'items.remove'),
      go: () => {
        change(next)
        clearFilter()
      },
    })
  }

  const rows = found.slice(current * PAGE, (current + 1) * PAGE)
  // The radio needs the list sorted by ID, so its order is not free.
  const items = useItems({
    count: rows.length,
    scope: [current, search, ...chosen, ...rows.map((entry) => entry.dmrId)].join(),
    label: (i) => String(rows[i]?.dmrId ?? ''),
    onRemove: (indexes) => {
      const gone = new Set(indexes.map((i) => rows[i]))
      change(list.filter((entry) => !gone.has(entry)))
    },
    add: { label: tr('radioddity/gd88:ids.add'), onAdd: () => setEditing('new') },
    clear: {
      text: tr('radioddity/gd88:ids.clearText'),
      onClear:
        list.length === 0
          ? null
          : () => {
              change([])
              clearFilter()
            },
    },
    onRevert:
      list === loaded
        ? null
        : () => {
            change(loaded)
            clearFilter()
          },
  })

  return (
    <PartPage
      heading={tr('radioddity/gd88:ids.heading')}
      busy={unsaved || radio !== null}
      notice={notice}
      serial={serial}
      file={{
        accept: '.csv',
        import: tr('radioddity/gd88:ids.import'),
        importTitle: tr('radioddity/gd88:ids.importTitle'),
        onImport: (file) => discarding(() => void importFile(file)),
        export: tr('radioddity/gd88:ids.export'),
        exportTitle: tr('radioddity/gd88:ids.exportTitle'),
        onExport: list.length === 0 ? null : exportFile,
      }}
      readTitle={tr('radioddity/gd88:ids.readTitle')}
      onRead={() => discarding(() => setRadio('read'))}
      writeTitle={tr(list.length === 0 ? 'radioddity/gd88:ids.empty' : 'radioddity/gd88:ids.writeTitle')}
      onWrite={list.length === 0 || list.length > MAX_RADIO_IDS ? null : () => setRadio('write')}
    >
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
          <p className="count-line">
            {tr('radioddity/gd88:ids.total', { count: list.length })}
            {unsaved && ` · ${tr('radioddity/gd88:ids.unsaved')}`}
          </p>
          <label>
            {tr('radioddity/gd88:ids.kind')}
            <select value={kind} onChange={(e) => setKind(e.target.value as ListKind)}>
              {KINDS.map((k) => (
                <option key={k} value={k}>
                  {tr(`radioddity/gd88:ids.kinds.${k}`, { bytes: ENTRY_LENGTHS[k] })}
                </option>
              ))}
            </select>
          </label>
        </div>
        {kind === 'simple' && <p className="hint note">{tr('radioddity/gd88:ids.simpleHint')}</p>}

        {list.length > OLD_MAX_RADIO_IDS && (
          <p className="hint note">
            {list.length > MAX_RADIO_IDS
              ? tr('radioddity/gd88:ids.tooMany', { max: MAX_RADIO_IDS })
              : tr('radioddity/gd88:ids.newFirmware', { max: OLD_MAX_RADIO_IDS, more: MAX_RADIO_IDS })}
          </p>
        )}

        {items.bar}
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
                  {items.heading}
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
                {rows.map((entry, i) => (
                  <tr key={entry.dmrId}>
                    {items.pick(i)}
                    <th scope="row">
                      <button type="button" className="link" title={tr('radioddity/gd88:ids.edit', { id: entry.dmrId })} onClick={() => setEditing(entry)}>
                        {entry.dmrId}
                      </button>
                    </th>
                    {TEXT_FIELDS.map((field) => (
                      <td key={field}>{entry[field]}</td>
                    ))}
                    <td>
                      {items.actions(i)}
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
          transfer={{ guide: GUIDE, transferSize: LIST_SPACE, endsEarly: true, read: readRadioIds, write: () => Promise.reject(new Error('not writing')) }}
          onRead={(bytes) => {
            const read = decodeRadioIds(bytes)
            const count = read.list.length
            if (count > 0) {
              setKind(read.kind)
            }
            show(read.list, count === 0 ? message('radioddity/gd88:ids.readEmpty') : message(`radioddity/gd88:ids.read.${read.kind}`, { count }))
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
            transferSize: list.length * ENTRY_LENGTHS[kind],
            read: () => Promise.reject(new Error('not reading')),
            write: (port, options) => writeRadioIds(port, list, kind, options),
          }}
          onWritten={() => {
            setSaved(list)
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

    </PartPage>
  )
}
