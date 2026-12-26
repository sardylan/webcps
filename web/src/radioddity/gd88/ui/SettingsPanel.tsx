import { Fragment, useEffect, useState } from 'react'
import { textOf, tr } from '../../../i18n'
import { filteredInput, fitText } from '../../../ui/fields'
import { MenuSections } from '../../../ui/MenuSections'
import type { SettingsPanelProps } from '../../../ui/model'
import type { Gd88Image } from '../codec/image'
import { DEVICE_INFO, readSettings, saveSettings, settingsOf, TEXT_SETTINGS, type SettingsErrors, type SettingsForm, type SettingsTab } from '../codec/settings'
import { AprsSymbolDialog, AprsSymbolField } from './AprsSymbolDialog'
import { PanelForm } from './PanelForm'

const readAll = (image: Gd88Image, tabs: readonly SettingsTab[]): SettingsForm => Object.assign({}, ...tabs.map((tab) => readSettings(image, tab)))

/** Settings (codec/settings.ts) saved together: for each part its texts, and a table for each group of the others. */
export function SettingsPanel({ image, tabs, changed, onSave, onTyped, onRevert }: SettingsPanelProps<Gd88Image> & { tabs: readonly SettingsTab[] }) {
  const stored = readAll(image, tabs)
  const [form, setForm] = useState(stored)
  const [found, setErrors] = useState<SettingsErrors>({})
  const [choosing, setChoosing] = useState(false)
  const aprsSymbol = { character: form.aprsSymbolTable ?? '', symbol: form.aprsSymbol ?? '' }
  const edited = Object.keys(stored).some((id) => form[id] !== stored[id])
  // Back to the stored values there is nothing to save, so nothing is wrong.
  const errors = edited ? found : {}
  const set = (id: string, text: string) => setForm((f) => ({ ...f, [id]: text }))

  // The first mistake may be far from the button that saves.
  useEffect(() => {
    if (Object.keys(found).length > 0) {
      document.querySelector('.settings-panel .field-error')?.scrollIntoView({ block: 'center' })
    }
  }, [found])

  const save = () => {
    let next = image
    let wrong: SettingsErrors = {}
    for (const tab of tabs) {
      const result = saveSettings(next, tab, form)
      next = result.image
      wrong = { ...wrong, ...result.errors }
    }
    setErrors(wrong)
    if (Object.keys(wrong).length === 0) {
      // A number may be typed in more than one way: the form then shows the stored one.
      setForm(readAll(next, tabs))
      onSave(next)
    }
  }

  const textFields = (tab: SettingsTab) => {
    const texts = TEXT_SETTINGS.filter((s) => s.tab === tab)
    return (
      texts.length > 0 && (
        <section>
          <h3>{tr(`radioddity/gd88:texts.${tab}`)}</h3>
          <div className="fields">
            {texts.map((s) => (
              <Fragment key={s.id}>
                <label>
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
                {s.id === 'aprsSymbol' && <AprsSymbolField {...aprsSymbol} onChoose={() => setChoosing(true)} />}
              </Fragment>
            ))}
          </div>
        </section>
      )
    )
  }

  return (
    <>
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
        {tabs.length > 1 && (
          <nav className="parts" aria-label={tr('radioddity/gd88:settings.parts')}>
            {tabs.map((tab) => (
              <a key={tab} href={`#part-${tab}`}>
                {tr(`radioddity/gd88:part.${tab}`)}
              </a>
            ))}
          </nav>
        )}
        {tabs.map((tab) => (
          <div key={tab} id={`part-${tab}`}>
            {tabs.length > 1 && <h2>{tr(`radioddity/gd88:part.${tab}`)}</h2>}
            {tab === 'menu' && <p className="hint">{tr('radioddity/gd88:settings.menuHint')}</p>}
            {tab !== 'other' && textFields(tab)}
            <MenuSections settings={settingsOf(image, tab)} values={form} errors={errors} onChange={set} />
            {tab === 'other' && textFields(tab)}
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
          </div>
        ))}
      </PanelForm>
      {choosing && (
        <AprsSymbolDialog
          {...aprsSymbol}
          onChoose={(character, symbol) => setForm((f) => ({ ...f, aprsSymbolTable: character, aprsSymbol: symbol }))}
          onClose={() => setChoosing(false)}
        />
      )}
    </>
  )
}
