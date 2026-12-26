// The GD-88's own components, adapted to the shared editor (model.ts).

import { useEffect, useState } from 'react'
import { tr } from '../../../i18n'
import type { SerialSupport } from '../../../serial/support'
import type { SettingsPanelProps } from '../../../ui/model'
import { Rich } from '../../../ui/Rich'
import type { Gd88Image } from '../codec/image'
import { RX_GROUPS, SCAN_LISTS } from '../codec/lists'
import { SETTINGS_TABS } from '../codec/settings'
import { ListsPanel } from './ListsPanel'
import { SettingsPanel } from './SettingsPanel'

export { ChannelEditor as ChannelDialog } from './ChannelEditor'
export { ContactsPanel as Contacts } from './ContactsPanel'

type PanelProps = SettingsPanelProps<Gd88Image>
export const RadioInfo = (props: PanelProps) => <SettingsPanel {...props} tabs={['device']} />
export const Settings = (props: PanelProps) => <SettingsPanel {...props} tabs={SETTINGS_TABS} />

/** The RX groups and the scan lists, each saved on its own. */
export function Lists({ onTyped, ...props }: PanelProps) {
  const [groups, setGroups] = useState(false)
  const [scans, setScans] = useState(false)
  useEffect(() => {
    onTyped(groups || scans)
    return () => onTyped(false)
  }, [groups, scans, onTyped])
  return (
    <>
      <ListsPanel {...props} title={'radioddity/gd88:lists.rxGroups'} kind={RX_GROUPS} onTyped={setGroups} />
      <ListsPanel {...props} title={'radioddity/gd88:lists.scanLists'} kind={SCAN_LISTS} onTyped={setScans} />
    </>
  )
}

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
