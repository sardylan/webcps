import { useEffect, useMemo, useRef, useState } from 'react'
import { tr } from '../../../i18n'
import { useItems } from '../../../ui/items'
import type { SettingsPanelProps } from '../../../ui/model'
import { addEntry, CALL_TYPES, readEntries, TALK_GROUP_KIND, writeEntry, type Entry, type EntryKind } from '../codec/entries'
import { RADIO_ID_ITEMS, TALK_GROUP_ITEMS } from '../codec/arrange'
import type { D878Image } from '../codec/image'
import { nameCharacter, NAME_LENGTH } from '../codec/name'
import { freePlace } from '../codec/tables'
import { TextField } from '../../../ui/TextField'
import { arranged } from './arranging'

const digit = (c: string): string | null => (/^\d$/.test(c) ? c : null)
/** The radio holds up to 10,000 talk groups: the search reaches the ones not drawn. */
const MAX_ROWS = 200

/** The talk groups, or the radio's own IDs, each on a line. The IDs are few, and need no search. */
export function EntriesPanel({ image, loaded, kind, onSave, onTyped }: SettingsPanelProps<D878Image> & { kind: EntryKind }) {
  const [search, setSearch] = useState('')
  /** The place of the entry just added, drawn even when it is past MAX_ROWS. */
  const [added, setAdded] = useState<number | null>(null)
  const body = useRef<HTMLTableSectionElement>(null)
  const isTalkGroups = kind === TALK_GROUP_KIND
  const entries = useMemo(() => readEntries(image, kind), [image, kind])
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

  const items = useItems({
    ...arranged({ image, loaded, kind: isTalkGroups ? TALK_GROUP_ITEMS : RADIO_ID_ITEMS, places: shown.map((e) => e.place), onSave }),
    label: (i) => shown[i]?.name ?? '',
    scope: wanted,
    add: {
      label: tr('anytone/d878uvii:entries.add'),
      onAdd:
        free === null
          ? null
          : () => {
              onSave(addEntry(image, kind, free, tr('anytone/d878uvii:entries.newName', { number: free + 1 })))
              setSearch('')
              setAdded(free)
            },
    },
  })

  const save = (entry: Entry) => {
    const result = writeEntry(image, kind, entry)
    if (result.ok) onSave(result.value)
  }

  return (
    <div className="settings-panel">
      {isTalkGroups && (
        <div className="toolbar">
          <label className="grow">
            {tr('editor.search')}
            <input type="search" value={search} placeholder={tr('anytone/d878uvii:entries.searchHint')} onChange={(e) => setSearch(e.target.value)} />
          </label>
        </div>
      )}
      {items.bar}
      <table className="channels">
        <thead>
          <tr>
            {items.heading}
            <th scope="col">{tr('anytone/d878uvii:entries.number')}</th>
            <th scope="col">{tr('channel.name')}</th>
            <th scope="col">{tr('anytone/d878uvii:entries.dmrId')}</th>
            {isTalkGroups && <th scope="col">{tr('anytone/d878uvii:entries.type')}</th>}
            <th scope="col">{tr('channels.actions')}</th>
          </tr>
        </thead>
        <tbody ref={body}>
          {shown.map((entry, i) => {
            const number = entry.place + 1
            return (
              <tr key={entry.place} data-place={entry.place} {...items.row(i)}>
                {items.pick(i)}
                <th scope="row">{number}</th>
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
                {isTalkGroups && (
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
                  {items.actions(i)}
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
      <p className="count-line">
        {tr('anytone/d878uvii:entries.shown', { shown: shown.length, total: entries.length, max: kind.table.count })}
      </p>
    </div>
  )
}
