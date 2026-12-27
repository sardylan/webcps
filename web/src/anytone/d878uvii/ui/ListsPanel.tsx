import { useMemo, useState } from 'react'
import { tr } from '../../../i18n'
import { useItems } from '../../../ui/items'
import type { SettingsPanelProps, TextKey } from '../../../ui/model'
import { TextField } from '../../../ui/TextField'
import { originOf, sourceOf, type ItemKind } from '../codec/arrange'
import type { D878Image } from '../codec/image'
import {
  HIDDEN_ZONES,
  readMembers,
  readScanOptions,
  SCAN_KIND,
  SCAN_PRIORITIES,
  SCAN_REVERTS,
  SELECTED_CHANNEL,
  writeMembers,
  writeScanOptions,
  ZONE_KIND,
  type ListKind,
  type ScanOptions,
} from '../codec/members'
import { nameCharacter, NAME_LENGTH } from '../codec/name'
import { addAt, freePlace, isUsed, readNames, rename, setUsed } from '../codec/tables'
import { arranged } from './arranging'

type Props = Pick<SettingsPanelProps<D878Image>, 'image' | 'loaded' | 'onSave' | 'onTyped'> & { kind: ListKind; lists: ItemKind }

/** The zones, the scan lists, the receive groups or the zones of the roaming; the members of the chosen one are below. */
export function ListsPanel({ image, loaded, kind, lists, title, onSave, onTyped }: Props & { title?: TextKey }) {
  const { table } = kind
  const names = useMemo(() => readNames(image, table), [image, table])
  const places = [...names.keys()]
  const [chosen, setChosen] = useState<number | undefined>(places[0])
  const place = chosen !== undefined && names.has(chosen) ? chosen : places[0]
  const free = freePlace(image, table)
  const options = arranged({ image, loaded, kind: lists, places, onSave })
  const items = useItems({
    ...options,
    label: (i) => names.get(places[i] ?? -1) ?? '',
    onOrder: (order) => {
      options.onOrder?.(order)
      // The list shown stays the same one.
      setChosen(places[order.findIndex((i) => places[i] === place)])
    },
    add: {
      label: tr('anytone/d878uvii:lists.add'),
      onAdd:
        free === null
          ? null
          : () => {
              onSave(addAt(image, table, free, tr('anytone/d878uvii:entries.newName', { number: free + 1 })))
              setChosen(free)
            },
    },
  })

  return (
    <div className="settings-panel">
      {title && <h2>{tr(title)}</h2>}
      {items.bar}
      {places.length > 0 && (
        <div className="item-list">
          <table className="channels">
            <thead>
              <tr>
                {items.heading}
                <th scope="col">{tr('anytone/d878uvii:entries.number')}</th>
                <th scope="col">{tr('channel.name')}</th>
                <th scope="col">{tr('anytone/d878uvii:lists.memberCount')}</th>
                {kind === ZONE_KIND && <th scope="col">{tr('anytone/d878uvii:lists.hidden')}</th>}
                <th scope="col">{tr('channels.actions')}</th>
              </tr>
            </thead>
            <tbody>
              {places.map((p, i) => {
                const name = names.get(p) ?? ''
                return (
                  <tr key={p} {...items.row(i)} className={p === place ? 'chosen' : ''}>
                    {items.pick(i)}
                    <th scope="row">
                      <button type="button" className="link" aria-pressed={p === place} aria-label={tr('anytone/d878uvii:lists.show', { name })} title={tr('anytone/d878uvii:lists.show', { name })} onClick={() => setChosen(p)}>
                        {p + 1}
                      </button>
                    </th>
                    <td>
                      <TextField
                        label={tr('anytone/d878uvii:entries.nameOf', { number: p + 1 })}
                        value={name}
                        character={nameCharacter}
                        max={NAME_LENGTH}
                        write={(next) => rename(image, table, p, next)}
                        onSave={onSave}
                        onTyped={onTyped}
                      />
                    </td>
                    <td>{readMembers(image, kind, p).length}</td>
                    {kind === ZONE_KIND && (
                      <td>
                        <input
                          type="checkbox"
                          aria-label={`${tr('anytone/d878uvii:lists.hidden')}, ${name}`}
                          checked={isUsed(image, HIDDEN_ZONES, p)}
                          onChange={(e) => onSave(setUsed(image, HIDDEN_ZONES, p, e.target.checked))}
                        />
                      </td>
                    )}
                    <td>{items.actions(i)}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
      {/* The ticks and the choices are of one list. */}
      {place !== undefined && <Members key={place} image={image} loaded={loaded} kind={kind} lists={lists} place={place} name={names.get(place) ?? ''} onSave={onSave} />}
    </div>
  )
}

function Members({ image, loaded, kind, lists, place, name, onSave }: Omit<Props, 'onTyped'> & { place: number; name: string }) {
  const [chosen, setChosen] = useState<readonly number[]>([])
  const available = useMemo(() => readNames(image, kind.of), [image, kind])
  const members = readMembers(image, kind, place)
  const origin = originOf(image, lists, place)
  const source = sourceOf(loaded, image)
  /** The ones it was loaded with, or null for a new list. */
  const before = isUsed(source, kind.table, origin) ? readMembers(source, kind, origin) : null
  const labelOf = (member: number): string => `${member + 1} - ${available.get(member) ?? tr('value.none')}`
  const set = (next: readonly number[]) => onSave(writeMembers(image, kind, place, next))
  const items = useItems({
    count: members.length,
    label: (i) => labelOf(members[i] ?? -1),
    onOrder: (order) => set(order.flatMap((i) => members.slice(i, i + 1))),
    onRemove: (indexes) => set(members.filter((_, i) => !indexes.includes(i))),
    clear: { text: tr('anytone/d878uvii:lists.clearMembersText'), onClear: members.length === 0 ? null : () => set([]) },
    onRevert: before && before.join() !== members.join() ? () => set(before) : null,
  })
  const others = [...available.keys()].filter((member) => !members.includes(member))
  // One that was added or removed elsewhere is not chosen any more.
  const adding = chosen.filter((member) => others.includes(member))

  return (
    <>
      <h3>{tr('anytone/d878uvii:lists.members', { name, count: members.length, max: kind.max })}</h3>
      {kind === SCAN_KIND && (
        <div className="fields">
          {scanFields(readScanOptions(image, place), [...available.keys()].map((channel) => [channel, labelOf(channel)]), (options) =>
            onSave(writeScanOptions(image, place, options)),
          )}
        </div>
      )}
      <div className="toolbar">
        <label className="grow">
          {tr('anytone/d878uvii:lists.available')}
          <select multiple size={6} value={adding.map(String)} onChange={(e) => setChosen([...e.target.selectedOptions].map((option) => Number(option.value)))}>
            {others.map((member) => (
              <option key={member} value={member}>
                {labelOf(member)}
              </option>
            ))}
          </select>
          <span className="hint">{tr('anytone/d878uvii:lists.pickHint')}</span>
        </label>
        <button
          type="button"
          disabled={adding.length === 0 || members.length + adding.length > kind.max}
          onClick={() => {
            set([...members, ...adding])
            setChosen([])
          }}
        >
          {tr('anytone/d878uvii:lists.addMembers', { count: adding.length })}
        </button>
      </div>
      {items.bar}
      {members.length > 0 && (
        <table className="channels">
          <thead>
            <tr>
              {items.heading}
              <th scope="col">{tr('anytone/d878uvii:lists.position')}</th>
              <th scope="col">{tr('channel.name')}</th>
              <th scope="col">{tr('channels.actions')}</th>
            </tr>
          </thead>
          <tbody>
            {members.map((member, i) => (
              <tr key={`${member} ${i}`} {...items.row(i)}>
                {items.pick(i)}
                <th scope="row">{i + 1}</th>
                <td className="name">{labelOf(member)}</td>
                <td>{items.actions(i)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </>
  )
}

/** What only a scan list has. */
const scanFields = (options: ScanOptions, channels: readonly [number, string][], onChange: (options: ScanOptions) => void) => {
  const codeSelect = (key: 'priorityCode' | 'revertCode', label: string, names: readonly string[]) => (
    <label>
      {label}
      <select value={options[key]} onChange={(e) => onChange({ ...options, [key]: Number(e.target.value) })}>
        {names.map((name, code) => (
          <option key={name} value={code}>
            {name}
          </option>
        ))}
        {names[options[key]] === undefined && <option value={options[key]}>{tr('value.codeAsRead', { code: options[key] })}</option>}
      </select>
    </label>
  )
  const channelSelect = (key: 'first' | 'second', label: string) => (
    <label>
      {label}
      <select value={options[key] ?? ''} onChange={(e) => onChange({ ...options, [key]: e.target.value === '' ? null : Number(e.target.value) })}>
        <option value="">{tr('value.none')}</option>
        <option value={SELECTED_CHANNEL}>{tr('anytone/d878uvii:scan.selectedChannel')}</option>
        {channels.map(([channel, name]) => (
          <option key={channel} value={channel}>
            {name}
          </option>
        ))}
      </select>
    </label>
  )
  return (
    <>
      {codeSelect('priorityCode', tr('anytone/d878uvii:scan.priority'), SCAN_PRIORITIES.map((p) => tr(`anytone/d878uvii:scanPriority.${p}`)))}
      {channelSelect('first', tr('anytone/d878uvii:scan.first'))}
      {channelSelect('second', tr('anytone/d878uvii:scan.second'))}
      {codeSelect('revertCode', tr('anytone/d878uvii:scan.revert'), SCAN_REVERTS.map((r) => tr(`anytone/d878uvii:scanRevert.${r}`)))}
    </>
  )
}
