// The FTM-100D's own components, adapted to the shared editor (model.ts).

import { tr } from '../../../i18n'
import { readChannel, writeChannel } from '../codec/channel'
import type { RadioImage } from '../codec/image'
import { writeSettings } from '../codec/radioSettings'
import type { SerialSupport } from '../../../serial/support'
import type { ChannelDialogProps, SettingsPanelProps } from '../../../ui/model'
import { Rich } from '../../../ui/Rich'
import { ChannelEditor } from './ChannelEditor'
import { SettingsPanel } from './SettingsPanel'

export function ChannelDialog({ image, slot, changed, onSave, onRevert, onClose }: ChannelDialogProps<RadioImage>) {
  return (
    <ChannelEditor
      channel={readChannel(image, slot)}
      changed={changed}
      onSave={(edit) => {
        const r = writeChannel(image, slot, edit)
        if (!r.ok) {
          return r.error
        }
        onSave(r.value)
        return null
      }}
      onRevert={onRevert}
      onClose={onClose}
    />
  )
}

export function Settings({ image, changed, onSave, onTyped, onRevert }: SettingsPanelProps<RadioImage>) {
  return (
    <SettingsPanel
      image={image}
      changed={changed}
      onSave={(edit) => {
        const r = writeSettings(image, edit)
        if (!r.ok) {
          return r.error
        }
        onSave(r.value)
        return null
      }}
      onTyped={onTyped}
      onRevert={onRevert}
    />
  )
}

export function Welcome({ serial }: { serial: SerialSupport }) {
  return (
    <main className="welcome">
      <h2>{tr('yaesu/ftm100d:welcome.title')}</h2>
      <p>
        <Rich id="yaesu/ftm100d:welcome.file" />
      </p>
      <p>
        {serial.available ? (
          <Rich id="yaesu/ftm100d:welcome.cable" />
        ) : (
          <span className="muted" title={serial.hint && tr(serial.hint)}>
            {tr(serial.reason)}
          </span>
        )}
      </p>
      <p>{tr('site.private')}</p>
    </main>
  )
}
