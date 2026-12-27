import { tr } from '../../../i18n'
import type { SettingsPanelProps, TextKey } from '../../../ui/model'
import { SettingsForm } from '../../../ui/SettingsForm'
import type { Gd88Image } from '../codec/image'
import { DEVICE_INFO, settingsOf, textsOf, type SettingsTab } from '../codec/settings'

const TEXTS: Partial<Record<SettingsTab, TextKey>> = {
  device: 'radioddity/gd88:texts.device',
  aprs: 'radioddity/gd88:texts.aprs',
  dmr: 'radioddity/gd88:texts.dmr',
  other: 'radioddity/gd88:texts.other',
}

const info = (image: Gd88Image) => (
  <section>
    <h3>{tr('radioddity/gd88:settings.info')}</h3>
    <table className="menu-settings">
      <tbody>
        {DEVICE_INFO.map(({ name, read }) => (
          <tr key={name}>
            <th scope="row">{tr(`radioddity/gd88:info.${name}`)}</th>
            <td>{read(image)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  </section>
)

/** The settings (codec/settings.ts) of some tabs, saved together. */
export function SettingsPanel({ image, tabs, changed, onSave, onTyped, onRevert }: SettingsPanelProps<Gd88Image> & { tabs: readonly SettingsTab[] }) {
  return (
    <SettingsForm
      bytes={image.bytes}
      parts={tabs.map((tab) => ({
        id: tab,
        title: `radioddity/gd88:part.${tab as Exclude<SettingsTab, 'device'>}`,
        about: tab === 'menu' ? 'radioddity/gd88:settings.menuHint' : undefined,
        textsTitle: TEXTS[tab],
        textsLast: tab === 'other',
        menu: settingsOf(image, tab),
        texts: textsOf(tab),
        more: tab === 'device' && info(image),
      }))}
      changed={changed}
      onSave={(bytes) => onSave({ ...image, bytes })}
      onTyped={onTyped}
      onRevert={onRevert}
    />
  )
}
