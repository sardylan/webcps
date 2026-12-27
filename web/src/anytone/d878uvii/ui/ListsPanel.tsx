import { useMemo, useState } from 'react'
import { tr } from '../../../i18n'
import { ConfirmDialog } from '../../../ui/ConfirmDialog'
import { moved } from '../../../codec/moved'
import type { SettingsPanelProps, TextKey } from '../../../ui/model'
import { useMoveButtons, useReorder } from '../../../ui/reorder'
import { areasChanged, copyAreas, type D878Image } from '../codec/image'
import {
  clearZones,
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
import { dropLost, referredTo } from '../codec/references'
import { addAt, freePlace, isUsed, readNames, removeAt, rename, setUsed } from '../codec/tables'
import { TextField } from './TextField'

/** The zones, the scan lists, the receive groups or the zones of the roaming: one is chosen, and its members are put in order. */
export function ListsPanel({ image, loaded, kind, title, onSave, onTyped }: SettingsPanelProps<D878Image> & { kind: ListKind; title?: TextKey }) {
  const { table } = kind
  const changed = areasChanged(loaded, image, kind.areas)
  const lists = useMemo(() => readNames(image, table), [image, table])
  const available = useMemo(() => readNames(image, kind.of), [image, kind])
  const places = [...lists.keys()]
  const [chosen, setChosen] = useState<number | undefined>(places[0])
  const [picked, setPicked] = useState<readonly number[]>([])
  const [asked, setAsked] = useState(false)
  const [clearing, setClearing] = useState(false)
  const place = chosen !== undefined && lists.has(chosen) ? chosen : places[0]
  const members = place === undefined ? [] : readMembers(image, kind, place)
  const free = freePlace(image, table)
  const kept = place === undefined || referredTo(image, table).has(place) || (kind === ZONE_KIND && lists.size === 1)
  const labelOf = (member: number): string => `${member + 1} - ${available.get(member) ?? tr('value.none')}`

  const setMembers = (next: readonly number[]) => {
    if (place !== undefined) onSave(writeMembers(image, kind, place, next))
  }
  const move = (from: number, to: number) => setMembers(moved(members, from, to))
  const drag = useReorder(move)
  const moveButtons = useMoveButtons(members.length, move, kind === SCAN_KIND ? 'scan' : '')

  const choose = (next: number | undefined) => {
    setChosen(next)
    setPicked([])
  }

  return (
    <div className="settings-panel">
      {title && <h2>{tr(title)}</h2>}
      <div className="toolbar">
        <label className="grow">
          {tr('anytone/d878uvii:lists.list')}
          <select value={place ?? ''} disabled={place === undefined} onChange={(e) => choose(Number(e.target.value))}>
            {place === undefined && <option value="">{tr('value.none')}</option>}
            {[...lists].map(([p, name]) => (
              <option key={p} value={p}>{`${p + 1} - ${name}`}</option>
            ))}
          </select>
        </label>
        <button
          type="button"
          disabled={free === null}
          onClick={() => {
            if (free !== null) {
              onSave(addAt(image, table, free, tr('anytone/d878uvii:lists.newName', { number: free + 1 })))
              choose(free)
            }
          }}
        >
          {tr('anytone/d878uvii:lists.add')}
        </button>
        <button type="button" disabled={kept} title={kept ? tr('anytone/d878uvii:entries.inUse') : undefined} onClick={() => setAsked(true)}>
          {tr('anytone/d878uvii:lists.remove')}
        </button>
        {kind === ZONE_KIND && (
          <button type="button" disabled={lists.size === 0 || (lists.size === 1 && members.length === 0)} onClick={() => setClearing(true)}>
            {tr('clear.button')}
          </button>
        )}
        {changed && (
          <button type="button" onClick={() => onSave(dropLost(copyAreas(image, loaded, kind.areas)))}>
            {tr('channel.revert')}
          </button>
        )}
      </div>

      {place !== undefined && (
        <>
          <div className="fields">
            <label>
              {tr('channel.name')}
              <TextField
                key={place}
                label={tr('channel.name')}
                value={lists.get(place) ?? ''}
                character={nameCharacter}
                max={NAME_LENGTH}
                write={(name) => rename(image, table, place, name)}
                onSave={onSave}
                onTyped={onTyped}
              />
              <span className="hint">{tr('anytone/d878uvii:channel.nameHint', { max: NAME_LENGTH })}</span>
            </label>
            {kind === ZONE_KIND && (
              <label className="check">
                <input type="checkbox" checked={isUsed(image, HIDDEN_ZONES, place)} onChange={(e) => onSave(setUsed(image, HIDDEN_ZONES, place, e.target.checked))} />
                {tr('anytone/d878uvii:lists.hidden')}
              </label>
            )}
            {kind === SCAN_KIND &&
              scanFields(readScanOptions(image, place), [...available.keys()].map((channel) => [channel, labelOf(channel)]), (options) =>
                onSave(writeScanOptions(image, place, options)),
              )}
          </div>

          <table className="channels">
            <caption>{tr('anytone/d878uvii:lists.members', { count: members.length, max: kind.max })}</caption>
            <tbody>
              {members.map((member, i) => (
                <tr key={`${member} ${i}`} {...drag.handle(i)} {...drag.target(i)}>
                  <th scope="row">{i + 1}</th>
                  <td className="name">{labelOf(member)}</td>
                  <td>
                    <span className="row-actions">
                      {moveButtons(i, labelOf(member))}
                      <button
                        type="button"
                        title={tr('anytone/d878uvii:lists.removeMember', { name: labelOf(member) })}
                        aria-label={tr('anytone/d878uvii:lists.removeMember', { name: labelOf(member) })}
                        onClick={() => setMembers(members.filter((_, at) => at !== i))}
                      >
                        ×
                      </button>
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>

          <div className="fields">
            <label>
              {tr('anytone/d878uvii:lists.available')}
              <select
                multiple
                size={10}
                value={picked.map(String)}
                onChange={(e) => setPicked([...e.target.selectedOptions].map((option) => Number(option.value)))}
              >
                {[...available.keys()]
                  .filter((member) => !members.includes(member))
                  .map((member) => (
                    <option key={member} value={member}>
                      {labelOf(member)}
                    </option>
                  ))}
              </select>
              <span className="hint">{tr('anytone/d878uvii:lists.pickHint')}</span>
            </label>
          </div>
          <button
            type="button"
            disabled={picked.length === 0 || members.length + picked.length > kind.max}
            onClick={() => {
              setMembers([...members, ...picked])
              setPicked([])
            }}
          >
            {tr('anytone/d878uvii:lists.addMembers', { count: picked.length })}
          </button>
        </>
      )}

      {clearing && (
        <ConfirmDialog
          title={tr('anytone/d878uvii:lists.clearZones')}
          confirm={tr('clear.confirm')}
          cancel={tr('channel.cancel')}
          onConfirm={() => {
            setClearing(false)
            choose(undefined)
            onSave(dropLost(clearZones(image, tr('anytone/d878uvii:lists.newName', { number: 1 }))))
          }}
          onCancel={() => setClearing(false)}
        >
          <p>{tr('anytone/d878uvii:lists.clearZonesText')}</p>
        </ConfirmDialog>
      )}

      {asked && place !== undefined && (
        <ConfirmDialog
          title={tr('anytone/d878uvii:lists.removeTitle', { name: lists.get(place) ?? '' })}
          confirm={tr('anytone/d878uvii:lists.removeConfirm')}
          cancel={tr('channel.cancel')}
          onConfirm={() => {
            setAsked(false)
            choose(undefined)
            const next = removeAt(image, table, place)
            onSave(dropLost(kind === ZONE_KIND ? setUsed(next, HIDDEN_ZONES, place, false) : next))
          }}
          onCancel={() => setAsked(false)}
        >
          <p>{tr('anytone/d878uvii:lists.removeText')}</p>
        </ConfirmDialog>
      )}
    </div>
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
