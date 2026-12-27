import { printable } from '../../../codec/settings'
import { tr } from '../../../i18n'
import { useItems } from '../../../ui/items'
import type { SettingsPanelProps } from '../../../ui/model'
import { MESSAGE_ITEMS } from '../codec/arrange'
import type { D878Image } from '../codec/image'
import { addMessage, MESSAGE_COUNT, MESSAGE_LENGTH, readMessage, usedMessages, writeMessage } from '../codec/messages'
import { TextField } from '../../../ui/TextField'
import { arranged } from './arranging'

/** The quick messages in use, each on a line. */
export function MessagesPanel({ image, loaded, onSave, onTyped }: SettingsPanelProps<D878Image>) {
  const used = usedMessages(image)
  const free = Array.from({ length: MESSAGE_COUNT }, (_, place) => place).find((place) => !used.includes(place))
  const items = useItems({
    ...arranged({ image, loaded, kind: MESSAGE_ITEMS, places: used, onSave }),
    label: (i) => String((used[i] ?? 0) + 1),
    add: {
      label: tr('anytone/d878uvii:entries.add'),
      typed: free !== undefined && free > (used.at(-1) ?? -1),
      onAdd: free === undefined ? null : () => onSave(addMessage(image, free, tr('anytone/d878uvii:entries.newName', { number: free + 1 }))),
    },
  })
  return (
    <div className="settings-panel">
      {items.bar}
      <p className="hint">{tr('anytone/d878uvii:messages.about', { max: MESSAGE_LENGTH })}</p>
      <table className="channels messages">
        <thead>
          <tr>
            {items.heading}
            <th scope="col">{tr('anytone/d878uvii:entries.number')}</th>
            <th scope="col">{tr('anytone/d878uvii:messages.text')}</th>
            <th scope="col">{tr('channels.actions')}</th>
          </tr>
        </thead>
        <tbody>
          {used.map((place, i) => {
            const number = place + 1
            return (
              <tr key={place} {...items.row(i)}>
                {items.pick(i)}
                <th scope="row">{number}</th>
                <td>
                  <TextField
                    label={tr('anytone/d878uvii:messages.textOf', { number })}
                    value={readMessage(image, place)}
                    character={printable}
                    max={MESSAGE_LENGTH}
                    write={(text) => writeMessage(image, place, text)}
                    onSave={onSave}
                    onTyped={onTyped}
                  />
                </td>
                <td>
                  {items.actions(i)}
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
      <p className="count-line">{tr('anytone/d878uvii:entries.shown', { shown: used.length, total: used.length, max: MESSAGE_COUNT })}</p>
    </div>
  )
}
