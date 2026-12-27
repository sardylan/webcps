import { printable } from '../../../codec/settings'
import { tr } from '../../../i18n'
import type { SettingsPanelProps } from '../../../ui/model'
import type { D878Image } from '../codec/image'
import { addMessage, MESSAGE_COUNT, MESSAGE_LENGTH, readMessage, removeMessage, usedMessages, writeMessage } from '../codec/messages'
import { TextField } from './TextField'

/** The quick messages in use, each on a line. */
export function MessagesPanel({ image, changed, onSave, onTyped, onRevert }: SettingsPanelProps<D878Image>) {
  const used = usedMessages(image)
  const free = Array.from({ length: MESSAGE_COUNT }, (_, place) => place).find((place) => !used.includes(place))
  return (
    <div className="settings-panel">
      <div className="toolbar">
        <button
          type="button"
          disabled={free === undefined}
          onClick={() => {
            if (free !== undefined) onSave(addMessage(image, free, tr('anytone/d878uvii:entries.newName', { number: free + 1 })))
          }}
        >
          {tr('anytone/d878uvii:entries.add')}
        </button>
        {changed && (
          <button type="button" onClick={onRevert}>
            {tr('channel.revert')}
          </button>
        )}
      </div>
      <p className="hint">{tr('anytone/d878uvii:messages.about', { max: MESSAGE_LENGTH })}</p>
      <table className="channels messages">
        <thead>
          <tr>
            <th scope="col">{tr('anytone/d878uvii:entries.number')}</th>
            <th scope="col">{tr('anytone/d878uvii:messages.text')}</th>
            <th scope="col">{tr('channels.actions')}</th>
          </tr>
        </thead>
        <tbody>
          {used.map((place) => {
            const number = place + 1
            return (
              <tr key={place}>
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
                  <button
                    type="button"
                    title={tr('anytone/d878uvii:messages.remove', { number })}
                    aria-label={tr('anytone/d878uvii:messages.remove', { number })}
                    onClick={() => onSave(removeMessage(image, place))}
                  >
                    ×
                  </button>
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
