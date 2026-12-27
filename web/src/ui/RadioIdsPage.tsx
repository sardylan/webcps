import { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react'
import { message, type Message, type Result } from '../codec/result'
import { textOf, tr } from '../i18n'
import { browserSerialSupport } from '../serial/support'
import { ConfirmDialog } from './ConfirmDialog'
import { downloadFile } from './download'
import { Countries } from './Countries'
import { filteredInput, fitText } from './fields'
import { useItems } from './items'
import type { Device } from '../devices'
import type { TransferOptions } from '../serial/port'
import type { CableGuide, TextKey } from './model'
import { RadioIdNetDialog, type MadeList } from './RadioIdNetDialog'
import { RadioDialog, type RadioDirection } from './RadioDialog'
import {
  countriesOf,
  findRadioIds,
  limitNote,
  parseRadioIds,
  putRadioId,
  radioIdsFile,
  TEXT_FIELDS,
  type ListKind,
  type RadioId,
} from '../codec/radioIds'
import { PartPage, type PartNotice } from './PartPage'

/** What the page needs from a radio that has such a list. */
export interface RadioIdsModel {
  device: Device
  /** Of the CSV file. */
  fileName: string
  heading: TextKey
  about: TextKey
  /** How long the cable takes. */
  slow: TextKey
  guide: CableGuide
  max: number
  /** What an older firmware holds. */
  oldMax?: number
  /** Bytes of the longest list. */
  listSpace: number
  read: (port: SerialPort, options: TransferOptions) => Promise<Result<Uint8Array>>
  decode: (bytes: Uint8Array) => { kind: ListKind; list: RadioId[] }
  /** Missing while the page cannot write to this radio; the lengths are the bytes of an entry of each kind. */
  writing?: {
    lengths: Readonly<Record<ListKind, number>>
    write: (port: SerialPort, list: readonly RadioId[], kind: ListKind, options: TransferOptions) => Promise<Result<void>>
  }
}

const PAGE = 100
const KINDS: readonly ListKind[] = ['full', 'simple']
const NEW: RadioId = { dmrId: 0, callsign: '', name: '', city: '', state: '', country: '' }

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
          <h2 id="radio-id-title">{entry ? tr('ids.edit', { id: entry.dmrId }) : tr('ids.addTitle')}</h2>
        </header>
        <div className="fields">
          <label>
            {tr('ids.dmrId')}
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
              {tr(`ids.${field}`)}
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
export function RadioIdsPage({ model }: { model: RadioIdsModel }) {
  const { guide, max, oldMax, listSpace: transferSize, writing } = model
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
  const [making, setMaking] = useState(false)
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

  /** Shows another list, from a file or from the radio; `copied` tells whether that holds just this list. */
  const show = (next: readonly RadioId[], text: Message, copied = true) => {
    setList(next)
    setLoaded(next)
    setSaved(copied ? next : [])
    clearFilter()
    setNotice({ error: false, text })
  }
  /** Does something that loses the changes, once the user confirms when there are any. */
  const discarding = (go: () => void) => {
    if (unsaved) {
      setAsked({ title: tr('discard.title'), text: tr('ids.leave'), confirm: tr('discard.discard'), go })
    } else {
      go()
    }
  }
  const importFile = async (file: File) => {
    const result = parseRadioIds(await file.text())
    if (result.ok) {
      show(result.value.list, message('ids.opened', { file: file.name, skipped: result.value.skipped }))
    } else {
      setNotice({ error: true, text: result.error })
    }
  }
  /** Shows the list made from the one of RadioID.net, once the user confirms when there is another. */
  const takeMade = ({ list: made, whole, kind: madeKind, text }: MadeList) => {
    const go = () => {
      setKind(madeKind)
      show(made, text, whole)
      setMaking(false)
    }
    if (list.length > 0) {
      setAsked({ title: tr('ids.replaceTitle'), text: tr('ids.replaceText'), confirm: tr('ids.replace'), go })
    } else {
      go()
    }
  }
  const exportFile = () => {
    downloadFile(model.fileName, radioIdsFile(list))
    setSaved(list)
  }
  /** Keeps or removes the entries found, once the user confirms. */
  const askBulk = (keeping: boolean) => {
    const inFound = new Set(found)
    const next = keeping ? found : list.filter((entry) => !inFound.has(entry))
    setAsked({
      title: tr(keeping ? 'ids.keepTitle' : 'ids.removeTitle', { count: found.length }),
      text: tr('ids.bulkText', { removed: list.length - next.length, left: next.length }),
      confirm: tr(keeping ? 'ids.keep' : 'items.remove'),
      go: () => {
        change(next)
        clearFilter()
      },
    })
  }

  const note = limitNote(list.length, max, oldMax)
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
    add: { label: tr('ids.add'), onAdd: () => setEditing('new') },
    clear: {
      text: tr('ids.clearText'),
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
      device={model.device}
      heading={tr(model.heading)}
      busy={unsaved || radio !== null}
      notice={notice}
      serial={serial}
      file={{
        accept: '.csv',
        import: tr('ids.import'),
        importTitle: tr('ids.importTitle'),
        more: (
          <button type="button" title={tr('ids.net.buttonTitle')} onClick={() => setMaking(true)}>
            {tr('ids.net.button')}
          </button>
        ),
        onImport: (file) => discarding(() => void importFile(file)),
        export: tr('ids.export'),
        exportTitle: tr('ids.exportTitle'),
        onExport: list.length === 0 ? null : exportFile,
      }}
      readTitle={tr('ids.readTitle')}
      onRead={() => discarding(() => setRadio('read'))}
      writeTitle={tr(list.length === 0 ? 'ids.empty' : 'ids.writeTitle')}
      onWrite={writing && (list.length === 0 || list.length > max ? null : () => setRadio('write'))}
    >
      <main>
        <p>{tr(model.about)}</p>
        {serial.available ? (
          <p className="hint note">{tr(model.slow)}</p>
        ) : (
          <p className="muted" title={serial.hint && tr(serial.hint)}>
            {tr(serial.reason)}
          </p>
        )}

        <div className="toolbar">
          <p className="count-line">
            {tr('ids.total', { count: list.length })}
            {unsaved && ` · ${tr('ids.unsaved')}`}
          </p>
          {writing && (
            <label>
              {tr('ids.kind')}
              <select value={kind} onChange={(e) => setKind(e.target.value as ListKind)}>
                {KINDS.map((k) => (
                  <option key={k} value={k}>
                    {tr(`ids.kinds.${k}`, { bytes: writing.lengths[k] })}
                  </option>
                ))}
              </select>
            </label>
          )}
        </div>
        {writing && kind === 'simple' && <p className="hint note">{tr('ids.simpleHint')}</p>}

        {note && <p className="hint note">{textOf(note)}</p>}

        {items.bar}
        {list.length > 0 && (
          <>
            <div className="toolbar">
              <label className="grow">
                {tr('editor.search')}
                <input
                  type="search"
                  value={typedSearch}
                  placeholder={tr('ids.searchHint')}
                  onChange={(e) => {
                    setSearch(e.target.value)
                    setPage(0)
                  }}
                />
              </label>
              <button type="button" disabled={!filtered || found.length === 0} onClick={() => askBulk(true)}>
                {tr('ids.keepFound')}
              </button>
              <button type="button" disabled={!filtered || found.length === 0} onClick={() => askBulk(false)}>
                {tr('ids.removeFound')}
              </button>
            </div>
            <details>
              <summary>{tr('ids.countries', { chosen: chosen.size, total: countries.length })}</summary>
              <Countries
                countries={countries}
                chosen={chosen}
                onChange={(next) => {
                  setChosen(next)
                  setPage(0)
                }}
              />
            </details>

            <table className="channels">
              <thead>
                <tr>
                  {items.heading}
                  <th scope="col">{tr('ids.dmrId')}</th>
                  {TEXT_FIELDS.map((field) => (
                    <th key={field} scope="col">
                      {tr(`ids.${field}`)}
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
                      <button type="button" className="link" title={tr('ids.edit', { id: entry.dmrId })} onClick={() => setEditing(entry)}>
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
                {tr('ids.previous')}
              </button>
              <button type="button" disabled={current >= pages - 1} onClick={() => setPage(current + 1)}>
                {tr('ids.next')}
              </button>
              <p className="count-line">{tr('ids.page', { page: current + 1, pages, found: found.length })}</p>
            </div>
          </>
        )}

      </main>

      {radio === 'read' && (
        <RadioDialog
          direction="read"
          transfer={{ guide, transferSize, endsEarly: true, read: model.read, write: () => Promise.reject(new Error('not writing')) }}
          onRead={(bytes) => {
            const read = model.decode(bytes)
            const count = read.list.length
            if (count > 0) {
              setKind(read.kind)
            }
            show(read.list, count === 0 ? message('ids.readEmpty') : message(`ids.read.${read.kind}`, { count }))
            setRadio(null)
          }}
          onClose={() => setRadio(null)}
        />
      )}
      {writing && radio === 'write' && (
        <RadioDialog
          direction="write"
          transfer={{
            guide,
            transferSize: list.length * writing.lengths[kind],
            read: () => Promise.reject(new Error('not reading')),
            write: (port, options) => writing.write(port, list, kind, options),
          }}
          onWritten={() => {
            setSaved(list)
            setNotice({ error: false, text: message('ids.written') })
            setRadio(null)
          }}
          onClose={() => setRadio(null)}
        />
      )}

      {making && (
        <RadioIdNetDialog max={max} oldMax={oldMax} kinds={writing?.lengths} slow={model.slow} onMade={takeMade} onClose={() => setMaking(false)} />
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
