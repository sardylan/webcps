import { useMemo, useState } from 'react'
import { tr } from '../../../i18n'
import { ChannelTable } from '../../../ui/ChannelTable'
import { ConfirmDialog } from '../../../ui/ConfirmDialog'
import { fitText, filteredInput } from '../../../ui/fields'
import type { SettingsPanelProps } from '../../../ui/model'
import {
  addChannel,
  addZone,
  channelTotal,
  MAX_CHANNELS,
  moveChannel,
  moveZone,
  removeChannel,
  removeZone,
  renumbered,
  USUAL_ZONE_CHANNELS,
  USUAL_ZONES,
} from '../codec/arrange'
import { isChanged, readChannels, restoreChannel } from '../codec/channel'
import { readContacts } from '../codec/contact'
import { originOf, type Gd88Image } from '../codec/image'
import { NAME_LENGTH } from '../codec/name'
import { readZones, renameZone, type Zone } from '../codec/zone'
import { ChannelEditor } from './ChannelEditor'
import { useMoveButtons, useReorder } from '../../../ui/reorder'
import { placeOf, slotLabel, slotOf } from './slots'
import { viewOf } from './view'

const nameCharacter = (c: string): string | null => (/^[ -~]$/.test(c) ? c : null)

/** The zone shown last, to come back to it from another tab of the editor. */
let lastZone = 0

/** The name of a zone, stored while it is typed; an empty one is not. */
function ZoneName({ zone, onRename }: { zone: Zone; onRename: (name: string) => void }) {
  /** What is typed while it cannot be stored, or null. */
  const [blank, setBlank] = useState<string | null>(null)
  return (
    <label>
      {tr('radioddity/gd88:zones.name')}
      <input
        value={blank ?? zone.name}
        spellCheck={false}
        autoComplete="off"
        title={tr('radioddity/gd88:channel.nameHint', { max: NAME_LENGTH })}
        onChange={filteredInput(
          (text, caret) => fitText(text, caret, nameCharacter, NAME_LENGTH),
          (name) => {
            const isBlank = name.trim() === ''
            setBlank(isBlank ? name : null)
            if (!isBlank) {
              onRename(name)
            }
          },
        )}
        onBlur={() => setBlank(null)}
      />
    </label>
  )
}

/** Something to remove or put back, waiting for the user's confirmation. */
interface Asked {
  title: string
  text: string
  confirm: string
  go: () => void
}

/** The zones, one tab each, with their channels. */
export function ZonesPanel({ image, loaded, changed, onSave, onRevert }: SettingsPanelProps<Gd88Image>) {
  const zones = readZones(image)
  const [chosen, setChosen] = useState(lastZone)
  const [editing, setEditing] = useState<number | null>(null)
  const [asked, setAsked] = useState<Asked | null>(null)
  const current = Math.min(chosen, zones.length - 1)
  const zone = zones[current]

  const show = (index: number) => {
    lastZone = index
    setChosen(index)
  }
  const placeZone = (from: number, to: number) => {
    onSave(moveZone(image, from, to))
    // The zone shown stays the same one.
    show(current === from ? to : current + (from < current ? -1 : 0) + (to < current || (to === current && from > current) ? 1 : 0))
  }
  const placeChannel = (from: number, to: number) => onSave(moveChannel(image, current, from, to))
  const zoneDrag = useReorder(placeZone)
  const channelDrag = useReorder(placeChannel)

  const rows = useMemo(() => {
    const contacts = new Map(readContacts(image).map((c) => [c.id, c.name]))
    return current < 0 ? [] : readChannels(image, current).map((channel, i) => viewOf(channel, slotOf(current, i), contacts))
  }, [image, current])
  const changedRows = new Set(rows.map((c) => c.slot).filter((slot) => isChanged(renumbered(loaded, image), image, placeOf(slot).zone, placeOf(slot).index)))
  const full = channelTotal(image) >= MAX_CHANNELS

  const moveButtons = useMoveButtons(rows.length, placeChannel)
  const actions = (slot: number) => {
    const { index } = placeOf(slot)
    const channel = slotLabel(slot)
    return (
      <span className="row-actions">
        {moveButtons(index, channel)}
        <button
          type="button"
          disabled={rows.length === 1}
          title={rows.length === 1 ? tr('radioddity/gd88:zones.lastChannel') : tr('radioddity/gd88:zones.removeChannel', { channel })}
          aria-label={tr('radioddity/gd88:zones.removeChannel', { channel })}
          onClick={() =>
            setAsked({
              title: tr('radioddity/gd88:zones.removeChannelTitle', { channel, name: rows[index]?.name ?? '' }),
              text: tr('radioddity/gd88:zones.removeChannelText'),
              confirm: tr('radioddity/gd88:zones.remove'),
              go: () => onSave(removeChannel(image, current, index)),
            })
          }
        >
          ×
        </button>
      </span>
    )
  }

  return (
    <div className="zones-panel">
      <div className="tabs sub" role="tablist" aria-label={tr('radioddity/gd88:zones.zones')}>
        {zones.map(({ index, name, channelCount }) => (
          // The wrapper is dragged: Firefox does not drag buttons.
          <span key={index} role="presentation" {...zoneDrag.handle(index)} {...zoneDrag.target(index)}>
            <button
              type="button"
              role="tab"
              id={`zone-${index}`}
              aria-selected={index === current}
              aria-controls="zone-channels"
              className={index === current ? 'active' : ''}
              onClick={() => show(index)}
            >
              {name} <span className="count">{channelCount}</span>
            </button>
          </span>
        ))}
      </div>

      <div className="toolbar">
        {zone && (
          <ZoneName
            key={current}
            zone={zone}
            onRename={(name) => {
              const result = renameZone(image, current, name)
              if (result.ok) {
                onSave(result.value)
              }
            }}
          />
        )}
        <button type="button" disabled={current <= 0} title={tr('radioddity/gd88:zones.leftTitle')} onClick={() => placeZone(current, current - 1)}>
          {tr('radioddity/gd88:zones.left')}
        </button>
        <button
          type="button"
          disabled={current >= zones.length - 1}
          title={tr('radioddity/gd88:zones.rightTitle')}
          onClick={() => placeZone(current, current + 1)}
        >
          {tr('radioddity/gd88:zones.right')}
        </button>
        <button
          type="button"
          disabled={full}
          onClick={() => {
            onSave(addZone(image))
            show(zones.length)
          }}
        >
          {tr('radioddity/gd88:zones.add')}
        </button>
        <button
          type="button"
          disabled={zones.length <= 1}
          onClick={() =>
            setAsked({
              title: tr('radioddity/gd88:zones.removeTitle', { zone: zone?.name ?? '' }),
              text: tr('radioddity/gd88:zones.removeText', { count: rows.length }),
              confirm: tr('radioddity/gd88:zones.remove'),
              go: () => {
                onSave(removeZone(image, current))
                show(Math.max(0, Math.min(current, zones.length - 2)))
              },
            })
          }
        >
          {tr('radioddity/gd88:zones.removeZone')}
        </button>
        {changed && (
          <button
            type="button"
            onClick={() =>
              setAsked({
                title: tr('radioddity/gd88:zones.revertTitle'),
                text: tr('radioddity/gd88:zones.revertText'),
                confirm: tr('radioddity/gd88:zones.revert'),
                go: onRevert,
              })
            }
          >
            {tr('radioddity/gd88:zones.revert')}
          </button>
        )}
      </div>

      {(zones.length > USUAL_ZONES || rows.length > USUAL_ZONE_CHANNELS) && (
        <p className="hint note">{tr('radioddity/gd88:zones.usual', { zones: USUAL_ZONES, channels: USUAL_ZONE_CHANNELS })}</p>
      )}

      <div id="zone-channels" role="tabpanel" aria-labelledby={`zone-${current}`}>
        <ChannelTable
          rows={rows}
          changed={changedRows}
          slotLabel={slotLabel}
          onEdit={setEditing}
          actions={actions}
          rowProps={(slot) => ({ ...channelDrag.handle(placeOf(slot).index), ...channelDrag.target(placeOf(slot).index) })}
        />
        <div className="toolbar below">
          <button
            type="button"
            disabled={full || current < 0}
            onClick={() => {
              onSave(addChannel(image, current))
              setEditing(slotOf(current, rows.length))
            }}
          >
            {tr('radioddity/gd88:zones.addChannel')}
          </button>
          <p className="count-line">{tr('radioddity/gd88:zones.total', { count: channelTotal(image), max: MAX_CHANNELS })}</p>
        </div>
      </div>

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
    </div>
  )
}
