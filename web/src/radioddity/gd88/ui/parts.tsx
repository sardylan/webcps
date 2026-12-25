// The GD-88's own components, adapted to the shared editor (model.ts).

import { tr } from '../../../i18n'
import type { SerialSupport } from '../../../serial/support'
import { Rich } from '../../../ui/Rich'

export { ChannelEditor as ChannelDialog } from './ChannelEditor'

export function Welcome({ serial }: { serial: SerialSupport }) {
  return (
    <main className="welcome">
      <h2>{tr('radioddity/gd88:welcome.title')}</h2>
      <p>
        {serial.available ? (
          <Rich id="radioddity/gd88:welcome.cable" />
        ) : (
          <span className="muted" title={serial.hint && tr(serial.hint)}>
            {tr(serial.reason)}
          </span>
        )}
      </p>
      <p>
        <Rich id="radioddity/gd88:welcome.file" />
      </p>
      <p>{tr('radioddity/gd88:welcome.readOnly')}</p>
      <p>{tr('site.private')}</p>
    </main>
  )
}
