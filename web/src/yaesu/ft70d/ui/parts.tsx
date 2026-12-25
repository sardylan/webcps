// The FT-70D's own components, adapted to the shared editor (model.tsx).

import type { SerialSupport } from '../../../serial/support'

export { ChannelEditor as ChannelDialog } from './ChannelEditor'
export { SettingsPanel as Settings } from './SettingsPanel'

export function Welcome({ serial }: { serial: SerialSupport }) {
  return (
    <main className="welcome">
      <h2>Open an FT-70D memory image</h2>
      <p>
        {serial.available ? (
          <>
            Connect the radio with a USB cable and use <strong>Radio → Read…</strong>.
          </>
        ) : (
          <span className="muted">{serial.reason}</span>
        )}
      </p>
      <p>
        Or use <strong>File → Open…</strong>, or drop the file here: an image read with this page or CHIRP (
        <code>.img</code>), a <code>.ft70d</code> file, or its memory buffer (65,216 bytes). The
        file is saved back in the same format.
      </p>
      <p>The file is read and changed in this browser only: it is never uploaded anywhere.</p>
    </main>
  )
}
