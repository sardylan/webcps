import { useEffect, useState } from 'react'
import {
  CALLSIGN_CHARACTERS,
  CALLSIGN_LENGTH,
  DTMF_LENGTH,
  dtmfCharacter,
  NAME_LENGTH,
  nameCharacter,
  PASSWORD_LENGTH,
  passwordCharacter,
} from '../codec/charset'
import type { Ft70Image } from '../codec/image'
import { MENU_SETTINGS, readSettingsEdit, validateSettings, writeSettings, type SettingsErrors, type SettingsEdit } from '../codec/settings'
import type { Message } from '../../../codec/result'
import { textOf, tr } from '../../../i18n'
import { filteredInput, fitText } from '../../../ui/fields'
import { MenuSections } from '../../../ui/MenuSections'
import type { SettingsPanelProps } from '../../../ui/model'

/** The form keeps the numbers as typed, so a field can be emptied while typing. */
interface Form extends Omit<SettingsEdit, 'menu'> {
  menu: Record<string, string>
}

const formOf = (edit: SettingsEdit): Form => ({
  ...edit,
  menu: Object.fromEntries(Object.entries(edit.menu).map(([id, value]) => [id, String(value)])),
})

const number = (text: string): number => (/^\d+$/.test(text) ? Number(text) : Number.NaN)

const editOfForm = (form: Form): SettingsEdit => ({
  ...form,
  menu: Object.fromEntries(Object.entries(form.menu).map(([id, text]) => [id, number(text)])),
})

const callsignCharacter = (c: string): string | null => (CALLSIGN_CHARACTERS.test(c.toUpperCase()) ? c.toUpperCase() : null)

// The settings the editor knows (doc/analysis/FT70D/ft70d-format.md): the texts and the
// Setup-menu settings (codec/settings.ts). Every other byte is kept.
export function SettingsPanel({ image, changed, onSave, onTyped, onRevert }: SettingsPanelProps<Ft70Image>) {
  const stored = readSettingsEdit(image)
  const [form, setForm] = useState<Form>(() => formOf(stored))
  const [found, setErrors] = useState<SettingsErrors>({})
  const [saveError, setSaveError] = useState<Message | null>(null)
  const edited = JSON.stringify(form) !== JSON.stringify(formOf(stored))
  // Back to the stored values there is nothing to save, so nothing is wrong.
  const errors = edited ? found : {}

  useEffect(() => {
    onTyped(edited)
    return () => onTyped(false)
  }, [edited, onTyped])

  const update = (change: (f: Form) => Form) => {
    setForm(change)
    setSaveError(null)
  }

  const save = () => {
    const edit = editOfForm(form)
    const invalid = validateSettings(edit, stored)
    setErrors(invalid)
    if (Object.keys(invalid).length > 0) {
      return
    }
    const r = writeSettings(image, edit)
    if (r.ok) {
      onSave(r.value)
    } else {
      setSaveError(r.error)
    }
  }

  const textField = (
    key: string,
    label: string,
    value: string,
    character: (c: string) => string | null,
    max: number,
    set: (f: Form, text: string) => Form,
    hint?: string,
  ) => {
    const error = errors[key]
    return (
      <label key={key}>
        {label}
        <input
          value={value}
          spellCheck={false}
          autoComplete="off"
          onChange={filteredInput(
            (typed, caret) => fitText(typed, caret, character, max),
            (text) => update((f) => set(f, text)),
          )}
        />
        {hint && <span className="hint">{hint}</span>}
        {error && <span className="field-error">{textOf(error)}</span>}
      </label>
    )
  }

  return (
    <div className="settings-panel">
      <form
        onSubmit={(e) => {
          e.preventDefault()
          save()
        }}
      >
        <section>
          <h3>{tr('yaesu/ft70d:settings.texts')}</h3>
          <div className="fields">
            {textField('callsign', tr('yaesu/ft70d:settings.callsign'), form.callsign, callsignCharacter, CALLSIGN_LENGTH, (f, callsign) => ({ ...f, callsign }),
              tr('yaesu:settings.callsignHint', { max: CALLSIGN_LENGTH }))}
            {textField('openingText', tr('yaesu/ft70d:settings.openingText'), form.openingText, nameCharacter, NAME_LENGTH, (f, openingText) => ({ ...f, openingText }),
              tr('yaesu/ft70d:settings.openingTextHint', { max: NAME_LENGTH }))}
            {textField('password', tr('yaesu/ft70d:settings.password'), form.password, passwordCharacter, PASSWORD_LENGTH, (f, password) => ({ ...f, password }),
              tr('yaesu/ft70d:settings.passwordHint', { max: PASSWORD_LENGTH }))}
          </div>
        </section>

        <MenuSections
          settings={MENU_SETTINGS}
          values={form.menu}
          errors={errors}
          onChange={(id, value) => update((f) => ({ ...f, menu: { ...f.menu, [id]: value } }))}
        />

        <section>
          <h3>{tr('yaesu/ft70d:settings.dtmf')}</h3>
          <p className="hint">{tr('yaesu/ft70d:settings.dtmfHint', { max: DTMF_LENGTH })}</p>
          <div className="fields">
            {form.dtmf.map((code, i) =>
              // The radio numbers them 1 to 9, then 0.
              textField(`dtmf.${i}`, tr('yaesu/ft70d:settings.dtmfCode', { number: (i + 1) % 10 }), code, dtmfCharacter, DTMF_LENGTH, (f, text) => ({ ...f, dtmf: f.dtmf.with(i, text) })),
            )}
          </div>
        </section>

        <section>
          <h3>{tr('yaesu/ft70d:settings.banks')}</h3>
          <p className="hint">{tr('yaesu/ft70d:settings.banksHint', { max: NAME_LENGTH })}</p>
          <div className="fields symbols">
            {form.banks.map((name, i) =>
              textField(`banks.${i}`, tr('yaesu/ft70d:settings.bank', { number: i + 1 }), name, nameCharacter, NAME_LENGTH, (f, text) => ({ ...f, banks: f.banks.with(i, text) })),
            )}
          </div>
        </section>

        {saveError && (
          <p className="field-error" role="alert">
            {textOf(saveError)}
          </p>
        )}

        <footer>
          {changed && (
            <button type="button" onClick={onRevert}>
              {tr('settings.revert')}
            </button>
          )}
          <button
            type="button"
            disabled={!edited}
            onClick={() => {
              setForm(formOf(stored))
              setErrors({})
              setSaveError(null)
            }}
          >
            {tr('settings.discard')}
          </button>
          <button type="submit" className="primary" disabled={!edited}>
            {tr('settings.save')}
          </button>
        </footer>
      </form>
      <p className="hint">
        {tr('yaesu/ft70d:settings.kept')}
      </p>
    </div>
  )
}
