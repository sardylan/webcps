import { Fragment, useEffect, useState, type ReactNode } from 'react'
import { readForm, saveForm, type SettingsErrors, type SettingsSet, type TextSetting } from '../codec/settings'
import { textOf, tr } from '../i18n'
import { AprsSymbolField } from './aprs/AprsSymbolField'
import { filteredInput, fitText } from './fields'
import { MenuSections } from './MenuSections'
import type { TextKey } from './model'
import { PanelForm } from './PanelForm'

/** A part of the form: its texts, and a table for each group of its other settings. */
export interface SettingsPart extends SettingsSet {
  id: string
  title: TextKey
  about?: TextKey
  /** The title of the texts, which come first unless `textsLast`. */
  textsTitle?: TextKey
  textsLast?: boolean
  /** Shown at the end. */
  more?: ReactNode
}

interface Props {
  bytes: Uint8Array
  parts: readonly SettingsPart[]
  /** True when the image differs from the loaded one. */
  changed: boolean
  onSave: (bytes: Uint8Array) => void
  onTyped: (typed: boolean) => void
  onRevert: () => void
}

/** Settings (codec/settings.ts) saved together. */
export function SettingsForm({ bytes, parts, changed, onSave, onTyped, onRevert }: Props) {
  const all: SettingsSet = { menu: parts.flatMap((p) => p.menu), texts: parts.flatMap((p) => p.texts) }
  const stored = readForm(bytes, all)
  const [form, setForm] = useState(stored)
  const [found, setErrors] = useState<SettingsErrors>({})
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
    const next = saveForm(bytes, all, form)
    setErrors(next.errors)
    if (Object.keys(next.errors).length === 0) {
      // A number may be typed in more than one way: the form then shows the stored one.
      setForm(readForm(next.bytes, all))
      onSave(next.bytes)
    }
  }

  const textFields = (title: TextKey | undefined, texts: readonly TextSetting[]) =>
    texts.length > 0 && (
      <section>
        {title && <h3>{tr(title)}</h3>}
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
              {s.id === 'aprsSymbol' && (
                <AprsSymbolField
                  character={form.aprsSymbolTable ?? ''}
                  symbol={form.aprsSymbol ?? ''}
                  onChoose={(character, symbol) => setForm((f) => ({ ...f, aprsSymbolTable: character, aprsSymbol: symbol }))}
                />
              )}
            </Fragment>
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
      {parts.length > 1 && (
        <nav className="parts" aria-label={tr('settings.parts')}>
          {parts.map((part) => (
            <a key={part.id} href={`#part-${part.id}`}>
              {tr(part.title)}
            </a>
          ))}
        </nav>
      )}
      {parts.map((part) => (
        <div key={part.id} id={`part-${part.id}`}>
          {parts.length > 1 && <h2>{tr(part.title)}</h2>}
          {part.about && <p className="hint">{tr(part.about)}</p>}
          {!part.textsLast && textFields(part.textsTitle, part.texts)}
          <MenuSections settings={part.menu} values={form} errors={errors} onChange={set} />
          {part.textsLast && textFields(part.textsTitle, part.texts)}
          {part.more}
        </div>
      ))}
    </PanelForm>
  )
}
