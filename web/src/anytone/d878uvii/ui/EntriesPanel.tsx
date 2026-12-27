import { useEffect, useMemo, useRef, useState } from 'react'
import { tr } from '../../../i18n'
import type { SettingsPanelProps } from '../../../ui/model'
import { moved } from '../../../codec/moved'
import { useMoveButtons, useReorder } from '../../../ui/reorder'
import { ConfirmDialog } from '../../../ui/ConfirmDialog'
import { addEntry, CALL_TYPES, clearTalkGroups, readEntries, removeEntry, TALK_GROUP_KIND, writeEntry, type Entry, type EntryKind, RADIO_ID_KIND } from '../codec/entries'
import type { D878Image } from '../codec/image'
import { nameCharacter, NAME_LENGTH } from '../codec/name'
import { orderRadioIds } from '../codec/radioIdOrder'
import { dropLost, referredTo } from '../codec/references'
import { freePlace } from '../codec/tables'
import { TextField } from './TextField'

const digit = (c: string): string | null => (/^\d$/.test(c) ? c : null)
/** The radio holds up to 10,000 talk groups: the search reaches the ones not drawn. */
const MAX_ROWS = 200

/** The talk groups, or the radio's own IDs, each on a line. The IDs are few: all are shown, and can be moved. */
export function EntriesPanel({ image, changed, kind, onSave, onTyped, onRevert }: SettingsPanelProps<D878Image> & { kind: EntryKind }) {
  const [search, setSearch] = useState('')
  /** The place of the entry just added, drawn even when it is past MAX_ROWS. */
  const [added, setAdded] = useState<number | null>(null)
  const [clearing, setClearing] = useState(false)
  const body = useRef<HTMLTableSectionElement>(null)
  const movable = kind === RADIO_ID_KIND
  const entries = useMemo(() => readEntries(image, kind), [image, kind])
  const referred = useMemo(() => referredTo(image, kind.table), [image, kind])
  const free = freePlace(image, kind.table)
  const wanted = search.trim().toLowerCase()
  const found = entries.filter((e) => e.name.toLowerCase().includes(wanted) || String(e.dmrId).startsWith(wanted))
  const shown = found.filter((e, i) => i < MAX_ROWS || e.place === added)

  // The new entry is ready to be named.
  useEffect(() => {
    if (added !== null) {
      const name = body.current?.querySelector<HTMLInputElement>(`[data-place="${added}"] input`)
      name?.focus()
      name?.select()
    }
  }, [added])

  const move = (from: number, to: number) => {
    setAdded(null)
    onSave(orderRadioIds(image, moved(entries.map((e) => e.place), from, to)))
  }
  const drag = useReorder(move)
  const moveButtons = useMoveButtons(entries.length, move)

  const save = (entry: Entry) => {
    const result = writeEntry(image, kind, entry)
    if (result.ok) onSave(result.value)
  }

  return (
    <div className="settings-panel">
      <div className="toolbar">
        {!movable && (
          <label className="grow">
            {tr('editor.search')}
            <input type="search" value={search} placeholder={tr('anytone/d878uvii:entries.searchHint')} onChange={(e) => setSearch(e.target.value)} />
          </label>
        )}
        <button
          type="button"
          disabled={free === null}
          onClick={() => {
            if (free !== null) {
              onSave(addEntry(image, kind, free, tr('anytone/d878uvii:entries.newName', { number: free + 1 })))
              setSearch('')
              setAdded(free)
            }
          }}
        >
          {tr('anytone/d878uvii:entries.add')}
        </button>
        {kind === TALK_GROUP_KIND && (
          <button type="button" disabled={entries.length <= 1} onClick={() => setClearing(true)}>
            {tr('clear.button')}
          </button>
        )}
        {changed && (
          <button type="button" onClick={onRevert}>
            {tr('channel.revert')}
          </button>
        )}
      </div>
      <table className="channels">
        <thead>
          <tr>
            <th scope="col">{tr('anytone/d878uvii:entries.number')}</th>
            <th scope="col">{tr('channel.name')}</th>
            <th scope="col">{tr('anytone/d878uvii:entries.dmrId')}</th>
            {kind === TALK_GROUP_KIND && <th scope="col">{tr('anytone/d878uvii:entries.type')}</th>}
            <th scope="col">{tr('channels.actions')}</th>
          </tr>
        </thead>
        <tbody ref={body}>
          {shown.map((entry, i) => {
            const number = entry.place + 1
            const kept = entries.length === 1 || referred.has(entry.place)
            return (
              <tr key={movable ? (image.radioIdOrigins?.[entry.place] ?? entry.place) : entry.place} data-place={entry.place} {...(movable && drag.target(i))}>
                {movable ? (
                  <th scope="row" title={tr('anytone/d878uvii:entries.drag')} {...drag.handle(i)}>
                    <span aria-hidden="true">⠿</span> {number}
                  </th>
                ) : (
                  <th scope="row">{number}</th>
                )}
                <td>
                  <TextField
                    label={tr('anytone/d878uvii:entries.nameOf', { number })}
                    value={entry.name}
                    character={nameCharacter}
                    max={NAME_LENGTH}
                    write={(name) => writeEntry(image, kind, { ...entry, name })}
                    onSave={onSave}
                    onTyped={onTyped}
                  />
                </td>
                <td>
                  <TextField
                    label={tr('anytone/d878uvii:entries.dmrIdOf', { number })}
                    value={String(entry.dmrId)}
                    character={digit}
                    max={8}
                    numeric
                    write={(dmrId) => writeEntry(image, kind, { ...entry, dmrId: dmrId === '' ? Number.NaN : Number(dmrId) })}
                    onSave={onSave}
                    onTyped={onTyped}
                  />
                </td>
                {kind === TALK_GROUP_KIND && (
                  <td>
                    <select
                      aria-label={tr('anytone/d878uvii:entries.typeOf', { number })}
                      value={entry.typeCode}
                      onChange={(e) => save({ ...entry, typeCode: Number(e.target.value) })}
                    >
                      {CALL_TYPES.map((type, code) => (
                        <option key={type} value={code}>
                          {tr(`anytone/d878uvii:callType.${type}`)}
                        </option>
                      ))}
                      {CALL_TYPES[entry.typeCode] === undefined && <option value={entry.typeCode}>{tr('value.codeAsRead', { code: entry.typeCode })}</option>}
                    </select>
                  </td>
                )}
                <td>
                  <span className="row-actions">
                    {movable && moveButtons(i, entry.name)}
                    <button
                      type="button"
                      disabled={kept}
                      title={kept ? tr('anytone/d878uvii:entries.inUse') : tr('anytone/d878uvii:entries.remove', { name: entry.name })}
                      aria-label={tr('anytone/d878uvii:entries.remove', { name: entry.name })}
                      onClick={() => {
                        setAdded(null)
                        onSave(removeEntry(image, kind, entry.place))
                      }}
                    >
                      ×
                    </button>
                  </span>
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
      <p className="count-line">
        {tr('anytone/d878uvii:entries.shown', { shown: shown.length, total: entries.length, max: kind.table.count })}
      </p>

      {clearing && (
        <ConfirmDialog
          title={tr('anytone/d878uvii:entries.clearTitle')}
          confirm={tr('clear.confirm')}
          cancel={tr('channel.cancel')}
          onConfirm={() => {
            setClearing(false)
            setSearch('')
            setAdded(null)
            onSave(dropLost(clearTalkGroups(image, tr('anytone/d878uvii:entries.newName', { number: 1 }))))
          }}
          onCancel={() => setClearing(false)}
        >
          <p>{tr('anytone/d878uvii:entries.clearText')}</p>
        </ConfirmDialog>
      )}
    </div>
  )
}
