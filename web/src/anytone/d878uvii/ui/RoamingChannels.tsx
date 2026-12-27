import { formatMhz, parseMhzFrom } from '../../../codec/frequency'
import { tr } from '../../../i18n'
import type { SettingsPanelProps } from '../../../ui/model'
import { areasChanged, copyAreas, type D878Image } from '../codec/image'
import { nameCharacter, NAME_LENGTH } from '../codec/name'
import { dropLost, referredTo } from '../codec/references'
import { ANY_COLOR_CODE, ANY_SLOT, readRoamingChannels, ROAMING_CHANNEL_AREAS, writeRoamingChannel, type RoamingChannel } from '../codec/roaming'
import { addAt, freePlace, removeAt, ROAMING_CHANNELS } from '../codec/tables'
import { TextField } from './TextField'

const shiftCharacter = (c: string): string | null => (c === ',' ? '.' : /^[\d.+-]$/.test(c) ? c : null)

/** The channels that the roaming tries, each on a line. */
export function RoamingChannels({ image, loaded, onSave, onTyped }: SettingsPanelProps<D878Image>) {
  const channels = readRoamingChannels(image)
  const referred = referredTo(image, ROAMING_CHANNELS)
  const free = freePlace(image, ROAMING_CHANNELS)

  const frequency = (channel: RoamingChannel, key: 'rxHz' | 'txHz', label: string) => (
    <TextField
      label={label}
      value={formatMhz(channel[key])}
      character={shiftCharacter}
      max={9}
      write={(text) => {
        // A TX frequency may be typed as a shift from the RX one.
        const hz = parseMhzFrom(text, key === 'txHz' ? channel.rxHz : Number.NaN)
        return hz.ok ? writeRoamingChannel(image, channel, { [key]: hz.value }) : hz
      }}
      onSave={onSave}
      onTyped={onTyped}
    />
  )
  const code = (channel: RoamingChannel, key: 'colorCode' | 'slotCode', label: string, names: readonly string[]) => (
    <select
      aria-label={label}
      value={channel[key]}
      onChange={(e) => {
        const next = writeRoamingChannel(image, channel, { [key]: Number(e.target.value) })
        if (next.ok) onSave(next.value)
      }}
    >
      {names.map((name, value) => (
        <option key={name} value={value}>
          {name}
        </option>
      ))}
      {names[channel[key]] === undefined && <option value={channel[key]}>{tr('value.codeAsRead', { code: channel[key] })}</option>}
    </select>
  )
  const any = tr('anytone/d878uvii:option.any')
  const colorCodes = [...Array.from({ length: ANY_COLOR_CODE }, (_, i) => String(i)), any]
  const slots = [...Array.from({ length: ANY_SLOT }, (_, i) => `TS${i + 1}`), any]

  return (
    <div className="settings-panel">
      <h2>{tr('anytone/d878uvii:roaming.channels')}</h2>
      <p className="hint">{tr('anytone/d878uvii:roaming.about')}</p>
      <div className="toolbar">
        <button
          type="button"
          disabled={free === null}
          onClick={() => {
            if (free !== null) onSave(addAt(image, ROAMING_CHANNELS, free, tr('anytone/d878uvii:entries.newName', { number: free + 1 })))
          }}
        >
          {tr('anytone/d878uvii:entries.add')}
        </button>
        {areasChanged(loaded, image, ROAMING_CHANNEL_AREAS) && (
          <button type="button" onClick={() => onSave(dropLost(copyAreas(image, loaded, ROAMING_CHANNEL_AREAS)))}>
            {tr('channel.revert')}
          </button>
        )}
      </div>
      <div className="wide">
        <table className="channels">
          <thead>
            <tr>
              <th scope="col">{tr('anytone/d878uvii:entries.number')}</th>
              <th scope="col">{tr('channel.name')}</th>
              <th scope="col">{tr('channel.rx')}</th>
              <th scope="col">{tr('channel.tx')}</th>
              <th scope="col">{tr('anytone/d878uvii:channel.colorCode')}</th>
              <th scope="col">{tr('anytone/d878uvii:channel.timeSlot')}</th>
              <th scope="col">{tr('channels.actions')}</th>
            </tr>
          </thead>
          <tbody>
            {channels.map((channel) => {
              const number = channel.place + 1
              const of = (what: string) => `${what}, ${number}`
              const kept = referred.has(channel.place)
              return (
                <tr key={channel.place}>
                  <th scope="row">{number}</th>
                  <td>
                    <TextField
                      label={of(tr('channel.name'))}
                      value={channel.name}
                      character={nameCharacter}
                      max={NAME_LENGTH}
                      write={(name) => writeRoamingChannel(image, channel, { name })}
                      onSave={onSave}
                      onTyped={onTyped}
                    />
                  </td>
                  <td>{frequency(channel, 'rxHz', of(tr('channel.rx')))}</td>
                  <td>{frequency(channel, 'txHz', of(tr('channel.tx')))}</td>
                  <td>{code(channel, 'colorCode', of(tr('anytone/d878uvii:channel.colorCode')), colorCodes)}</td>
                  <td>{code(channel, 'slotCode', of(tr('anytone/d878uvii:channel.timeSlot')), slots)}</td>
                  <td>
                    <button
                      type="button"
                      disabled={kept}
                      title={kept ? tr('anytone/d878uvii:roaming.inUse') : tr('anytone/d878uvii:entries.remove', { name: channel.name })}
                      aria-label={tr('anytone/d878uvii:entries.remove', { name: channel.name })}
                      onClick={() => onSave(removeAt(image, ROAMING_CHANNELS, channel.place))}
                    >
                      ×
                    </button>
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </div>
  )
}
