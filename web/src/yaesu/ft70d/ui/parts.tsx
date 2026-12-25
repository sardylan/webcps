// The FT-70D's own components, adapted to the shared editor (model.ts).

import { tr } from '../../../i18n'
import type { SerialSupport } from '../../../serial/support'
import { Rich } from '../../../ui/Rich'

export { ChannelEditor as ChannelDialog } from './ChannelEditor'
export { SettingsPanel as Settings } from './SettingsPanel'

export function Welcome({ serial }: { serial: SerialSupport }) {
  return (
    <main className="welcome">
      <h2>{tr('yaesu/ft70d:welcome.title')}</h2>
      <p>
        {serial.available ? (
          <Rich id="yaesu/ft70d:welcome.cable" />
        ) : (
          <span className="muted" title={serial.hint && tr(serial.hint)}>
            {tr(serial.reason)}
          </span>
        )}
      </p>
      <p>
        <Rich id="yaesu/ft70d:welcome.file" />
      </p>
      <p>{tr('site.private')}</p>
    </main>
  )
}
