// The GD-88's own components, adapted to the shared editor (model.ts).

import { tr } from '../../../i18n'
import type { SerialSupport } from '../../../serial/support'
import type { SettingsPanelProps } from '../../../ui/model'
import { Rich } from '../../../ui/Rich'
import type { Gd88Image } from '../codec/image'
import { RX_GROUPS, SCAN_LISTS } from '../codec/lists'
import { ListsPanel } from './ListsPanel'
import { SettingsPanel } from './SettingsPanel'

export { ChannelEditor as ChannelDialog } from './ChannelEditor'
export { ContactsPanel as Contacts } from './ContactsPanel'

type PanelProps = SettingsPanelProps<Gd88Image>
export const RxGroups = (props: PanelProps) => <ListsPanel {...props} kind={RX_GROUPS} />
export const ScanLists = (props: PanelProps) => <ListsPanel {...props} kind={SCAN_LISTS} />
export const Device = (props: PanelProps) => <SettingsPanel {...props} tab="device" />
export const Radio = (props: PanelProps) => <SettingsPanel {...props} tab="radio" />
export const Menu = (props: PanelProps) => <SettingsPanel {...props} tab="menu" />
export const Other = (props: PanelProps) => <SettingsPanel {...props} tab="other" />
export const Dmr = (props: PanelProps) => <SettingsPanel {...props} tab="dmr" />
export const Aprs = (props: PanelProps) => <SettingsPanel {...props} tab="aprs" />
export const Buttons = (props: PanelProps) => <SettingsPanel {...props} tab="buttons" />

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
