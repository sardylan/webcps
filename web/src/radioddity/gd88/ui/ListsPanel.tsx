import { useState } from 'react'
import { fail, message } from '../../../codec/result'
import { tr } from '../../../i18n'
import { useItems } from '../../../ui/items'
import type { SettingsPanelProps, TextKey } from '../../../ui/model'
import { TextField } from '../../../ui/TextField'
import { renumbered } from '../codec/arrange'
import { LIST_COUNT } from '../codec/channel'
import { readContacts } from '../codec/contact'
import type { Gd88Image } from '../codec/image'
import { orderLists, removeLists, restoreLists } from '../codec/listOrder'
import { channelRefs, listsChanged, readList, readListNames, SCAN_LISTS, SCAN_TX_MODES, writeList, type List, type ListKind, type ScanOptions } from '../codec/lists'
import { freeName, NAME_LENGTH } from '../codec/name'

const nameCharacter = (c: string): string | null => (/^[ -~]$/.test(c) ? c : null)

type Props = Omit<SettingsPanelProps<Gd88Image>, 'changed' | 'onRevert'> & { title: TextKey; kind: ListKind }

/** The RX groups or the scan lists; the members of the chosen one are below. */
export function ListsPanel({ image, loaded, title, kind, onSave, onTyped }: Props) {
  const source = renumbered(loaded, image)
  const names = readListNames(image, kind)
  const places = [...names.keys()]
  const [chosen, setChosen] = useState<number | undefined>(places[0])
  const place = chosen !== undefined && names.has(chosen) ? chosen : places[0]
  const free = Array.from({ length: LIST_COUNT }, (_, i) => i + 1).find((p) => !names.has(p))
  const available: [number, string][] =
    kind === SCAN_LISTS ? [...channelRefs(image)] : readContacts(image).map((c) => [c.id, `${c.name} (${c.dmrId})`])

  const store = (at: number, list: List) => {
    const result = writeList(image, kind, at, list)
    if (result.ok) onSave(result.value)
  }
  const placesOf = (indexes: readonly number[]) => indexes.flatMap((i) => places.slice(i, i + 1))
  const items = useItems({
    count: places.length,
    label: (i) => names.get(places[i] ?? 0) ?? '',
    onOrder: (order) => {
      onSave(orderLists(image, kind, places, placesOf(order)))
      // The list shown stays the same one.
      setChosen(places[order.findIndex((i) => places[i] === place)])
    },
    onRemove: (indexes) => onSave(removeLists(image, kind, placesOf(indexes))),
    removeText: (indexes) => tr('radioddity/gd88:lists.removeText', { count: indexes.length }),
    add: {
      label: tr('radioddity/gd88:lists.add'),
      onAdd:
        free === undefined
          ? null
          : () => {
              const name = freeName(kind === SCAN_LISTS ? 'Scan' : 'Group', [...names.values()])
              store(free, { ...readList(image, kind, free), name, members: [] })
              setChosen(free)
            },
    },
    clear: { text: tr('radioddity/gd88:lists.clearText'), onClear: places.length === 0 ? null : () => onSave(removeLists(image, kind, places)) },
    onRevert: listsChanged(source, image, kind) ? () => onSave(restoreLists(image, source, kind)) : null,
  })

  return (
    <div className="settings-panel">
      <h2>{tr(title)}</h2>
      {items.bar}
      {places.length > 0 && (
        <div className="item-list">
          <table className="channels">
            <thead>
              <tr>
                {items.heading}
                <th scope="col">{tr('radioddity/gd88:contacts.number')}</th>
                <th scope="col">{tr('channel.name')}</th>
                <th scope="col">{tr('radioddity/gd88:lists.memberCount')}</th>
                <th scope="col">{tr('channels.actions')}</th>
              </tr>
            </thead>
            <tbody>
              {places.map((p, i) => (
                <tr key={p} {...items.row(i)} className={p === place ? 'chosen' : ''}>
                  {items.pick(i)}
                  <th scope="row">
                    <button
                      type="button"
                      className="link"
                      aria-pressed={p === place}
                      aria-label={tr('radioddity/gd88:lists.show', { name: names.get(p) ?? '' })}
                      title={tr('radioddity/gd88:lists.show', { name: names.get(p) ?? '' })}
                      onClick={() => setChosen(p)}
                    >
                      {p}
                    </button>
                  </th>
                  <td>
                    <TextField
                      label={tr('radioddity/gd88:lists.nameOf', { number: p })}
                      value={names.get(p) ?? ''}
                      character={nameCharacter}
                      max={NAME_LENGTH}
                      write={(name) => (name.trim() === '' ? fail(message('radioddity/gd88:error.noName')) : writeList(image, kind, p, { ...readList(image, kind, p), name }))}
                      onSave={onSave}
                      onTyped={onTyped}
                    />
                  </td>
                  <td>{readList(image, kind, p).members.length}</td>
                  <td>{items.actions(i)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {place !== undefined && (
        <Members
          // The ticks are of one list.
          key={place}
          list={readList(image, kind, place)}
          loaded={readList(source, kind, place)}
          max={kind.max}
          available={available}
          onChange={(list) => store(place, list)}
        />
      )}
    </div>
  )
}

interface MembersProps {
  list: List
  /** The one that was loaded in this place. */
  loaded: List
  max: number
  /** Everything that can be a member, with its name. */
  available: readonly [number, string][]
  onChange: (list: List) => void
}

function Members({ list, loaded, max, available, onChange }: MembersProps) {
  const [chosen, setChosen] = useState<readonly number[]>([])
  const { members, scan } = list
  const names = new Map(available)
  const nameOf = (i: number): string => names.get(members[i] ?? 0) ?? tr('value.code', { code: members[i] ?? 0 })
  const set = (next: number[]) => onChange({ ...list, members: next })
  const items = useItems({
    count: members.length,
    label: nameOf,
    onOrder: (order) => set(order.flatMap((i) => members.slice(i, i + 1))),
    onRemove: (indexes) => set(members.filter((_, i) => !indexes.includes(i))),
    clear: { text: tr('radioddity/gd88:lists.clearMembersText'), onClear: members.length === 0 ? null : () => set([]) },
    onRevert: loaded.name !== '' && loaded.members.join() !== members.join() ? () => set(loaded.members) : null,
  })
  const others = available.filter(([member]) => !members.includes(member))
  // One that was added or removed elsewhere is not chosen any more.
  const adding = chosen.filter((member) => others.some(([other]) => other === member))

  return (
    <>
      <h3>{tr('radioddity/gd88:lists.members', { name: list.name, count: members.length, max })}</h3>
      {scan && <div className="fields">{scanFields(scan, available, (change) => onChange({ ...list, scan: { ...scan, ...change } }))}</div>}
      <div className="toolbar">
        <label className="grow">
          {tr('radioddity/gd88:lists.available')}
          <select multiple size={6} value={adding.map(String)} onChange={(e) => setChosen([...e.target.selectedOptions].map((option) => Number(option.value)))}>
            {others.map(([member, name]) => (
              <option key={member} value={member}>
                {name}
              </option>
            ))}
          </select>
        </label>
        <button
          type="button"
          disabled={adding.length === 0 || members.length + adding.length > max}
          onClick={() => {
            set([...members, ...adding])
            setChosen([])
          }}
        >
          {tr('radioddity/gd88:lists.addMembers')}
        </button>
      </div>
      {items.bar}
      {members.length > 0 && (
        <table className="channels">
          <thead>
            <tr>
              {items.heading}
              <th scope="col">{tr('radioddity/gd88:contacts.number')}</th>
              <th scope="col">{tr('channel.name')}</th>
              <th scope="col">{tr('channels.actions')}</th>
            </tr>
          </thead>
          <tbody>
            {members.map((member, i) => (
              <tr key={`${member} ${i}`} {...items.row(i)}>
                {items.pick(i)}
                <th scope="row">{i + 1}</th>
                <td className="name">{nameOf(i)}</td>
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
const scanFields = (scan: ScanOptions, channels: readonly [number, string][], onChange: (change: Partial<ScanOptions>) => void) => (
  <>
    <label className="check">
      <input type="checkbox" checked={scan.talkBack} onChange={(e) => onChange({ talkBack: e.target.checked })} />
      {tr('radioddity/gd88:lists.talkBack')}
    </label>
    <label>
      {tr('radioddity/gd88:lists.txMode')}
      <select value={scan.txModeCode} onChange={(e) => {
          const txModeCode = Number(e.target.value)
          // A chosen channel must exist: the first one, until the user chooses.
          const isNew = SCAN_TX_MODES.get(txModeCode) === 'chosen' && !channels.some(([channel]) => channel === scan.txChannel)
          onChange({ txModeCode, ...(isNew && { txChannel: channels[0]?.[0] ?? 0 }) })
        }}>
        {[...SCAN_TX_MODES].map(([code, mode]) => (
          <option key={code} value={code}>
            {tr(`radioddity/gd88:scanTx.${mode}`)}
          </option>
        ))}
        {!SCAN_TX_MODES.has(scan.txModeCode) && <option value={scan.txModeCode}>{tr('value.codeAsRead', { code: scan.txModeCode })}</option>}
      </select>
    </label>
    {SCAN_TX_MODES.get(scan.txModeCode) === 'chosen' && (
      <label>
        {tr('radioddity/gd88:lists.txChannel')}
        <select value={scan.txChannel} onChange={(e) => onChange({ txChannel: Number(e.target.value) })}>
          {!channels.some(([channel]) => channel === scan.txChannel) && <option value={scan.txChannel}>{tr('value.none')}</option>}
          {channels.map(([channel, name]) => (
            <option key={channel} value={channel}>
              {name}
            </option>
          ))}
        </select>
      </label>
    )}
  </>
)
