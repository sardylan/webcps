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
  const [saveError, setSaveError] = useState<string | null>(null)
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
  ) => (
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
      {errors[key] && <span className="field-error">{errors[key]}</span>}
    </label>
  )

  return (
    <div className="settings-panel">
      <form
        onSubmit={(e) => {
          e.preventDefault()
          save()
        }}
      >
        <section>
          <h3>Callsign, opening message and password</h3>
          <div className="fields">
            {textField('callsign', 'My callsign (digital)', form.callsign, callsignCharacter, CALLSIGN_LENGTH, (f, callsign) => ({ ...f, callsign }),
              `Up to ${CALLSIGN_LENGTH} characters: A–Z, 0–9, "/" and "-". Sent in C4FM digital mode.`)}
            {textField('openingText', 'Opening message text', form.openingText, nameCharacter, NAME_LENGTH, (f, openingText) => ({ ...f, openingText }),
              `Up to ${NAME_LENGTH} characters, shown at power-on when the opening message is MSG.`)}
            {textField('password', 'Password', form.password, passwordCharacter, PASSWORD_LENGTH, (f, password) => ({ ...f, password }),
              `Up to ${PASSWORD_LENGTH} characters: 0–9, A–D, "*" and "#". With 40 PASSWD on, the radio asks for it at power-on: write it down. Anyone with the file can read it.`)}
          </div>
        </section>

        <MenuSections
          settings={MENU_SETTINGS}
          values={form.menu}
          errors={errors}
          onChange={(id, value) => update((f) => ({ ...f, menu: { ...f.menu, [id]: value } }))}
        />

        <section>
          <h3>DTMF memories</h3>
          <p className="hint">Up to {DTMF_LENGTH} characters: 0–9, A–D, "*", "#" and "-".</p>
          <div className="fields">
            {form.dtmf.map((code, i) =>
              // The radio numbers them 1 to 9, then 0.
              textField(`dtmf.${i}`, `DTMF ${(i + 1) % 10}`, code, dtmfCharacter, DTMF_LENGTH, (f, text) => ({ ...f, dtmf: f.dtmf.with(i, text) })),
            )}
          </div>
        </section>

        <section>
          <h3>Bank names</h3>
          <p className="hint">Up to {NAME_LENGTH} characters. The channels of each bank are kept as read.</p>
          <div className="fields symbols">
            {form.banks.map((name, i) =>
              textField(`banks.${i}`, `Bank ${i + 1}`, name, nameCharacter, NAME_LENGTH, (f, text) => ({ ...f, banks: f.banks.with(i, text) })),
            )}
          </div>
        </section>

        {saveError && (
          <p className="field-error" role="alert">
            {saveError}
          </p>
        )}

        <footer>
          {changed && (
            <button type="button" onClick={onRevert}>
              Revert settings to loaded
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
            Discard edits
          </button>
          <button type="submit" className="primary" disabled={!edited}>
            Save settings
          </button>
        </footer>
      </form>
      <p className="hint">
        Settings not listed here (the VFO state, the channels of each bank, programmable keys…) are kept exactly
        as read.
      </p>
    </div>
  )
}
