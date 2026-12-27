import { useState } from 'react'
import type { Message } from '../../../codec/result'
import { textOf, tr } from '../../../i18n'
import { filteredInput, fitText } from '../../../ui/fields'
import type { SettingsPanelProps, TextKey } from '../../../ui/model'
import { renumbered } from '../codec/arrange'
import { LIST_COUNT } from '../codec/channel'
import { readContacts } from '../codec/contact'
import type { Gd88Image } from '../codec/image'
import { channelRefs, listsChanged, readList, readListNames, restoreLists, SCAN_LISTS, SCAN_TX_MODES, writeList, type List, type ListKind, type ScanOptions } from '../codec/lists'
import { NAME_LENGTH } from '../codec/name'
import { PanelForm } from '../../../ui/PanelForm'

const nameCharacter = (c: string): string | null => (/^[ -~]$/.test(c) ? c : null)

/** The RX groups or the scan lists: one is chosen, and its members are ticked. */
export function ListsPanel({ image, loaded, title, kind, onSave, onTyped }: Omit<SettingsPanelProps<Gd88Image>, 'changed' | 'onRevert'> & { title: TextKey; kind: ListKind }) {
  const source = renumbered(loaded, image)
  const names = readListNames(image, kind)
  /** The lists typed in and not saved yet, by place. */
  const [drafts, setDrafts] = useState<ReadonlyMap<number, List>>(new Map())
  const places = [...new Set([...names.keys(), ...drafts.keys()])].sort((a, b) => a - b)
  const [chosen, setChosen] = useState<number | undefined>(places[0])
  const [error, setError] = useState<{ place: number; text: Message } | null>(null)
  const free = Array.from({ length: LIST_COUNT }, (_, i) => i + 1).find((place) => !places.includes(place))

  const place = chosen !== undefined && places.includes(chosen) ? chosen : places[0]
  const list = place === undefined ? undefined : (drafts.get(place) ?? readList(image, kind, place))
  const available: [number, string][] =
    kind === SCAN_LISTS ? [...channelRefs(image)] : readContacts(image).map((c) => [c.id, `${c.name} (${c.dmrId})`])

  const edit = (change: Partial<List>) => {
    if (place !== undefined && list) {
      setDrafts((all) => new Map(all).set(place, { ...list, ...change }))
    }
  }
  const editScan = (scan: ScanOptions, change: Partial<ScanOptions>) => edit({ scan: { ...scan, ...change } })

  const add = () => {
    if (free !== undefined) {
      setDrafts((all) => new Map(all).set(free, { ...readList(image, kind, free), name: '', members: [] }))
      setChosen(free)
    }
  }

  const save = () => {
    let next = image
    for (const [at, draft] of drafts) {
      const result = writeList(next, kind, at, draft)
      if (!result.ok) {
        setError({ place: at, text: result.error })
        setChosen(at)
        return
      }
      next = result.value
    }
    setError(null)
    setDrafts(new Map())
    onSave(next)
  }

  return (
    <PanelForm
      edited={drafts.size > 0}
      changed={listsChanged(source, image, kind)}
      onTyped={onTyped}
      onRevert={() => {
        setDrafts(new Map())
        setError(null)
        onSave(restoreLists(image, source, kind))
      }}
      onDiscard={() => {
        setDrafts(new Map())
        setError(null)
      }}
      onSave={save}
    >
      <h2>{tr(title)}</h2>
      <div className="toolbar">
        <label className="grow">
          {tr('radioddity/gd88:lists.list')}
          <select value={place ?? ''} disabled={places.length === 0} onChange={(e) => setChosen(Number(e.target.value))}>
            {places.length === 0 && <option value="">{tr('value.none')}</option>}
            {places.map((p) => (
              <option key={p} value={p}>{`${p} - ${drafts.get(p)?.name ?? names.get(p) ?? ''}`}</option>
            ))}
          </select>
        </label>
        <button type="button" disabled={free === undefined} onClick={add}>
          {tr('radioddity/gd88:lists.add')}
        </button>
      </div>

      {list && (
        <>
          <div className="fields">
            <label>
              {tr('channel.name')}
              <input
                value={list.name}
                spellCheck={false}
                autoComplete="off"
                onChange={filteredInput((typed, caret) => fitText(typed, caret, nameCharacter, NAME_LENGTH), (name) => edit({ name }))}
              />
              <span className="hint">{tr('radioddity/gd88:channel.nameHint', { max: NAME_LENGTH })}</span>
            </label>
            {list.scan && scanFields(list.scan, available, (change) => list.scan && editScan(list.scan, change))}
          </div>
          {error?.place === place && (
            <p className="field-error" role="alert">
              {textOf(error?.text ?? '')}
            </p>
          )}
          <fieldset className="members">
            <legend>{tr('radioddity/gd88:lists.members', { count: list.members.length, max: kind.max })}</legend>
            {available.map(([member, name]) => (
              <label key={member}>
                <input
                  type="checkbox"
                  checked={list.members.includes(member)}
                  onChange={(e) => edit({ members: e.target.checked ? [...list.members, member] : list.members.filter((m) => m !== member) })}
                />
                {name}
              </label>
            ))}
          </fieldset>
        </>
      )}
    </PanelForm>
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
      <select value={scan.txModeCode} onChange={(e) => onChange({ txModeCode: Number(e.target.value) })}>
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
