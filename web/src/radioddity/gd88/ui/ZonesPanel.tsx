import { useMemo, useState } from 'react'
import { fail, message } from '../../../codec/result'
import { tr } from '../../../i18n'
import { ChannelTable } from '../../../ui/ChannelTable'
import { useItems } from '../../../ui/items'
import type { SettingsPanelProps } from '../../../ui/model'
import { TextField } from '../../../ui/TextField'
import {
  addChannel,
  addZone,
  arrangeChannels,
  arrangeZones,
  channelsChanged,
  channelTotal,
  clearChannels,
  clearZones,
  MAX_CHANNELS,
  renumbered,
  restoreZoneChannels,
  USUAL_ZONE_CHANNELS,
  USUAL_ZONES,
} from '../codec/arrange'
import { isChanged, readChannels, restoreChannel } from '../codec/channel'
import { readContacts } from '../codec/contact'
import { originOf, type Gd88Image } from '../codec/image'
import { NAME_LENGTH } from '../codec/name'
import { readZones, renameZone } from '../codec/zone'
import { ChannelEditor } from './ChannelEditor'
import { placeOf, slotLabel, slotOf } from './slots'
import { viewOf } from './view'

const nameCharacter = (c: string): string | null => (/^[ -~]$/.test(c) ? c : null)

/** The zone shown last, to come back to it from another tab of the editor. */
let lastZone = 0

/** The zones, and the channels of the chosen one. */
export function ZonesPanel({ image, loaded, changed, onSave, onTyped, onRevert }: SettingsPanelProps<Gd88Image>) {
  const zones = readZones(image)
  /** `shown` counts the times a zone was chosen: ticks on the channels of the one before are dropped. */
  const [{ chosen, shown }, setChosen] = useState({ chosen: lastZone, shown: 0 })
  const [editing, setEditing] = useState<number | null>(null)
  const current = Math.min(chosen, zones.length - 1)
  const anyChanged = useMemo(() => changed || readZones(image).some(({ index }) => channelsChanged(loaded, image, index)), [changed, loaded, image])

  const show = (index: number) => {
    lastZone = index
    setChosen({ chosen: index, shown: shown + 1 })
  }
  /** Leaves these zones in this order; the one shown stays the same, where it is still there. */
  const placeZones = (order: number[]) => {
    onSave(arrangeZones(image, order))
    const next = order.indexOf(current)
    show(next === -1 ? Math.min(current, order.length - 1) : next)
  }

  const rows = useMemo(() => {
    const contacts = new Map(readContacts(image).map((c) => [c.id, c.name]))
    return current < 0 ? [] : readChannels(image, current).map((channel, i) => viewOf(channel, slotOf(current, i), contacts))
  }, [image, current])
  const changedRows = new Set(rows.map((c) => c.slot).filter((slot) => isChanged(renumbered(loaded, image), image, placeOf(slot).zone, placeOf(slot).index)))
  const full = channelTotal(image) >= MAX_CHANNELS
  const without = (count: number, indexes: readonly number[]): number[] => Array.from({ length: count }, (_, i) => i).filter((i) => !indexes.includes(i))

  const zoneItems = useItems({
    count: zones.length,
    label: (i) => zones[i]?.name ?? '',
    onOrder: placeZones,
    onRemove: (indexes) => placeZones(without(zones.length, indexes)),
    removeText: (indexes) => tr('radioddity/gd88:zones.removeText', { count: indexes.reduce((sum, i) => sum + (zones[i]?.channelCount ?? 0), 0) }),
    atLeast: 1,
    add: {
      label: tr('radioddity/gd88:zones.add'),
      typed: true,
      onAdd: full
        ? null
        : () => {
            onSave(addZone(image))
            show(zones.length)
          },
    },
    clear: {
      text: tr('radioddity/gd88:zones.clearText'),
      onClear: () => {
        onSave(clearZones(image))
        show(0)
      },
    },
    onRevert: anyChanged
      ? () => {
          onRevert()
          show(0)
        }
      : null,
    revertText: tr('radioddity/gd88:zones.revertText'),
  })
  const channelItems = useItems({
    count: rows.length,
    scope: String(shown),
    label: (i) => `${slotLabel(slotOf(current, i))} ${rows[i]?.name ?? ''}`,
    onOrder: (order) => onSave(arrangeChannels(image, current, order)),
    onRemove: (indexes) => onSave(arrangeChannels(image, current, without(rows.length, indexes))),
    removeText: (indexes) => tr('radioddity/gd88:zones.removeChannelText', { count: indexes.length }),
    atLeast: 1,
    add: {
      label: tr('radioddity/gd88:zones.addChannel'),
      onAdd:
        full || current < 0
          ? null
          : () => {
              onSave(addChannel(image, current))
              setEditing(slotOf(current, rows.length))
            },
    },
    clear: { text: tr('radioddity/gd88:zones.clearChannelsText'), onClear: current < 0 ? null : () => onSave(clearChannels(image, current)) },
    onRevert: current >= 0 && channelsChanged(loaded, image, current) ? () => onSave(restoreZoneChannels(image, loaded, current)) : null,
  })

  return (
    <div className="zones-panel">
      {zoneItems.bar}
      <div className="item-list">
        <table className="channels">
          <thead>
            <tr>
              {zoneItems.heading}
              <th scope="col">{tr('radioddity/gd88:contacts.number')}</th>
              <th scope="col">{tr('radioddity/gd88:zones.name')}</th>
              <th scope="col">{tr('radioddity/gd88:zones.channels')}</th>
              <th scope="col">{tr('channels.actions')}</th>
            </tr>
          </thead>
          <tbody>
            {zones.map(({ index, name, channelCount }) => (
              <tr key={index} {...zoneItems.row(index)} className={index === current ? 'chosen' : ''}>
                {zoneItems.pick(index)}
                <th scope="row">
                  <button
                    type="button"
                    className="link"
                    aria-pressed={index === current}
                    aria-label={tr('radioddity/gd88:zones.show', { zone: name })}
                    title={tr('radioddity/gd88:zones.show', { zone: name })}
                    onClick={() => show(index)}
                  >
                    {index + 1}
                  </button>
                </th>
                <td>
                  <TextField
                    label={tr('radioddity/gd88:zones.nameOf', { number: index + 1 })}
                    value={name}
                    character={nameCharacter}
                    max={NAME_LENGTH}
                    write={(text) => (text.trim() === '' ? fail(message('radioddity/gd88:error.noZoneName')) : renameZone(image, index, text))}
                    onSave={onSave}
                    onTyped={onTyped}
                  />
                </td>
                <td>{channelCount}</td>
                <td>{zoneItems.actions(index)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {(zones.length > USUAL_ZONES || rows.length > USUAL_ZONE_CHANNELS) && (
        <p className="hint note">{tr('radioddity/gd88:zones.usual', { zones: USUAL_ZONES, channels: USUAL_ZONE_CHANNELS })}</p>
      )}

      <h2>{tr('radioddity/gd88:zones.channelsOf', { zone: zones[current]?.name ?? '' })}</h2>
      {channelItems.bar}
      <ChannelTable rows={rows} changed={changedRows} slotLabel={slotLabel} onEdit={setEditing} items={channelItems} />
      <p className="count-line">{tr('radioddity/gd88:zones.total', { count: channelTotal(image), max: MAX_CHANNELS })}</p>

      {editing !== null && (
        <ChannelEditor
          key={editing}
          image={image}
          slot={editing}
          changed={changedRows.has(editing) && originOf(image, placeOf(editing).zone, placeOf(editing).index) !== null}
          onSave={(next) => {
            onSave(next)
            setEditing(null)
          }}
          onRevert={() => {
            onSave(restoreChannel(image, renumbered(loaded, image), placeOf(editing).zone, placeOf(editing).index))
            setEditing(null)
          }}
          onClose={() => setEditing(null)}
        />
      )}
    </div>
  )
}
