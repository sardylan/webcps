// The AT-D878UVII Plus's own components, adapted to the shared editor (model.ts).

import { tr } from '../../../i18n'
import type { SerialSupport } from '../../../serial/support'
import type { SettingsPanelProps } from '../../../ui/model'
import { Rich } from '../../../ui/Rich'
import { GROUP_ITEMS, ROAMING_ZONE_ITEMS, SCAN_ITEMS, ZONE_ITEMS } from '../codec/arrange'
import { RADIO_ID_KIND, TALK_GROUP_KIND } from '../codec/entries'
import type { D878Image } from '../codec/image'
import { GROUP_KIND, ROAMING_KIND, SCAN_KIND, ZONE_KIND } from '../codec/members'
import { APRS_FILTERS, ENCRYPTION_TABLES, FM_STATIONS, HOT_KEY_TABLES, ROAMING_TABLES, SIGNALLING_TABLES } from '../codec/rowTables'
import type { RowTable } from '../codec/rows'
import { EntriesPanel } from './EntriesPanel'
import { ListsPanel } from './ListsPanel'
import { RoamingChannels } from './RoamingChannels'
import { RowsPanel } from './RowsPanel'

export { ChannelEditor as ChannelDialog } from './ChannelEditor'
export { MessagesPanel as Messages } from './MessagesPanel'
export { SettingsPanel as Settings } from './SettingsPanel'

type PanelProps = SettingsPanelProps<D878Image>
/** Some tables of small records, each reverted on its own. */
const Rows = ({ tables, ...props }: PanelProps & { tables: readonly RowTable[] }) => tables.map((table) => <RowsPanel key={table.id} {...props} table={table} />)
export const Encryption = (props: PanelProps) => <Rows {...props} tables={ENCRYPTION_TABLES} />
export const HotKeys = (props: PanelProps) => <Rows {...props} tables={HOT_KEY_TABLES} />
export const Signalling = (props: PanelProps) => <Rows {...props} tables={SIGNALLING_TABLES} />
export const AprsFilters = (props: PanelProps) => <RowsPanel {...props} table={APRS_FILTERS} />
export const FmStations = (props: PanelProps) => <RowsPanel {...props} table={FM_STATIONS} />

export const Zones = (props: PanelProps) => <ListsPanel {...props} kind={ZONE_KIND} lists={ZONE_ITEMS} />
/** Each is reverted on its own. */
export const Lists = (props: PanelProps) => (
  <>
    <ListsPanel {...props} kind={GROUP_KIND} lists={GROUP_ITEMS} title={'anytone/d878uvii:lists.rxGroups'} />
    <ListsPanel {...props} kind={SCAN_KIND} lists={SCAN_ITEMS} title={'anytone/d878uvii:lists.scanLists'} />
  </>
)
export const Roaming = (props: PanelProps) => (
  <>
    <RoamingChannels {...props} />
    <ListsPanel {...props} kind={ROAMING_KIND} lists={ROAMING_ZONE_ITEMS} title={'anytone/d878uvii:roaming.zones'} />
    <Rows {...props} tables={ROAMING_TABLES} />
  </>
)
export const TalkGroups = (props: PanelProps) => <EntriesPanel {...props} kind={TALK_GROUP_KIND} />
export const RadioIds = (props: PanelProps) => <EntriesPanel {...props} kind={RADIO_ID_KIND} />

export function Welcome({ serial }: { serial: SerialSupport }) {
  return (
    <main className="welcome">
      <h2>{tr('anytone/d878uvii:welcome.title')}</h2>
      <p>
        {serial.available ? (
          <Rich id="anytone/d878uvii:welcome.cable" />
        ) : (
          <span className="muted" title={serial.hint && tr(serial.hint)}>
            {tr(serial.reason)}
          </span>
        )}
      </p>
      <p>
        <Rich id="anytone/d878uvii:welcome.file" />
      </p>
      <p>{tr('site.private')}</p>
    </main>
  )
}
