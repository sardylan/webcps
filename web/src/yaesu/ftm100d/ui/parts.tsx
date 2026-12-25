// The FTM-100D's own components, adapted to the shared editor (model.tsx).

import { readChannel, writeChannel } from '../codec/channel'
import type { RadioImage } from '../codec/image'
import { writeSettings } from '../codec/radioSettings'
import type { SerialSupport } from '../../../serial/support'
import type { ChannelDialogProps, SettingsPanelProps } from '../../../ui/model'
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
      <h2>Open an FTM-100D SD-card backup</h2>
      <p>
        Use <strong>File → Open…</strong> or drop the file here. A full backup (<code>CLNFTM100D.dat</code>, in{' '}
        <code>FTM100D/BACKUP/CLONE/</code> on the card) or a memory backup (<code>MEMFTM100D.dat</code>) both work.
      </p>
      <p>
        {serial.available ? (
          <>
            Or connect the radio with its PC cable and use <strong>Radio → Read…</strong>.
          </>
        ) : (
          <span className="muted">{serial.reason}</span>
        )}
      </p>
      <p>The file is read and changed in this browser only: it is never uploaded anywhere.</p>
    </main>
  )
}
