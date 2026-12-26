import { useState } from 'react'
import { textOf, tr } from '../../../i18n'
import { filteredInput, fitText } from '../../../ui/fields'
import { MenuSections } from '../../../ui/MenuSections'
import type { SettingsPanelProps } from '../../../ui/model'
import type { Gd88Image } from '../codec/image'
import { DEVICE_INFO, readSettings, saveSettings, settingsOf, TEXT_SETTINGS, type SettingsErrors, type SettingsTab } from '../codec/settings'
import { PanelForm } from './PanelForm'

/** A tab of settings (codec/settings.ts): its texts, and a table for each group of the others. */
export function SettingsPanel({ image, tab, changed, onSave, onTyped, onRevert }: SettingsPanelProps<Gd88Image> & { tab: SettingsTab }) {
  const stored = readSettings(image, tab)
  const [form, setForm] = useState(stored)
  const [found, setErrors] = useState<SettingsErrors>({})
  const edited = Object.keys(stored).some((id) => form[id] !== stored[id])
  // Back to the stored values there is nothing to save, so nothing is wrong.
  const errors = edited ? found : {}
  const set = (id: string, text: string) => setForm((f) => ({ ...f, [id]: text }))
  const texts = TEXT_SETTINGS.filter((s) => s.tab === tab)

  const save = () => {
    const result = saveSettings(image, tab, form)
    setErrors(result.errors)
    if (Object.keys(result.errors).length === 0) {
      // A number may be typed in more than one way: the form then shows the stored one.
      setForm(readSettings(result.image, tab))
      onSave(result.image)
    }
  }

  const textFields = texts.length > 0 && (
    <section>
      <h3>{tr(tab === 'other' ? 'radioddity/gd88:settings.messages' : 'radioddity/gd88:settings.texts')}</h3>
      <div className="fields">
        {texts.map((s) => (
          <label key={s.id}>
            {textOf(s.label)}
            <input
              value={form[s.id] ?? ''}
              spellCheck={false}
              autoComplete="off"
              onChange={filteredInput(
                (typed, caret) => fitText(typed, caret, s.character, s.max),
                (text) => set(s.id, text),
              )}
            />
            {s.hint && <span className="hint">{textOf(s.hint)}</span>}
            {errors[s.id] && (
              <span className="field-error" role="alert">
                {textOf(errors[s.id] ?? '')}
              </span>
            )}
          </label>
        ))}
      </div>
    </section>
  )

  return (
    <PanelForm
      edited={edited}
      changed={changed}
      onTyped={onTyped}
      onRevert={onRevert}
      onDiscard={() => {
        setForm(stored)
        setErrors({})
      }}
      onSave={save}
    >
      {tab === 'device' && (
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
      )}
      {tab === 'menu' && <p className="hint">{tr('radioddity/gd88:settings.menuHint')}</p>}
      {tab !== 'other' && textFields}
      <MenuSections settings={settingsOf(image, tab)} values={form} errors={errors} onChange={set} />
      {tab === 'other' && textFields}
    </PanelForm>
  )
}
