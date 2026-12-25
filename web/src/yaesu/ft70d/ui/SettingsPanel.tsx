import { useEffect, useState } from 'react'
import { CALLSIGN_LENGTH, NAME_LENGTH, nameCharacter } from '../codec/charset'
import type { Ft70Image } from '../codec/image'
import { MENU_SETTINGS, readSettingsEdit, validateSettings, writeSettings, type SettingsErrors, type SettingsEdit } from '../codec/settings'
import { MenuSections } from '../../../ui/MenuSections'
import type { SettingsPanelProps } from '../../../ui/model'

/** The form keeps the numbers as typed, so a field can be emptied while typing. */
interface Form {
  callsign: string
  openingText: string
  menu: Record<string, string>
}

const formOf = (edit: SettingsEdit): Form => ({
  callsign: edit.callsign,
  openingText: edit.openingText,
  menu: Object.fromEntries(Object.entries(edit.menu).map(([id, value]) => [id, String(value)])),
})

const number = (text: string): number => (/^\d+$/.test(text) ? Number(text) : Number.NaN)

const editOfForm = (form: Form): SettingsEdit => ({
  callsign: form.callsign,
  openingText: form.openingText,
  menu: Object.fromEntries(Object.entries(form.menu).map(([id, text]) => [id, number(text)])),
})

// The settings the editor knows (doc/analysis/FT70D/ft70d-format.md): the callsign, the opening
// message and the Setup-menu settings (codec/settings.ts). Every other byte is kept.
export function SettingsPanel({ image, changed, onSave, onTyped, onRevert }: SettingsPanelProps<Ft70Image>) {
  const stored = readSettingsEdit(image)
  const [form, setForm] = useState<Form>(() => formOf(stored))
  const [errors, setErrors] = useState<SettingsErrors>({})
  const [saveError, setSaveError] = useState<string | null>(null)
  const edited = JSON.stringify(form) !== JSON.stringify(formOf(stored))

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
    const found = validateSettings(edit, stored)
    setErrors(found)
    if (Object.keys(found).length > 0) {
      return
    }
    const r = writeSettings(image, edit)
    if (r.ok) {
      onSave(r.value)
    } else {
      setSaveError(r.error)
    }
  }

  const error = (key: string) => (errors[key] ? <span className="field-error">{errors[key]}</span> : null)

  return (
    <div className="settings-panel">
      <form
        onSubmit={(e) => {
          e.preventDefault()
          save()
        }}
      >
        <section>
          <h3>Callsign and opening message</h3>
          <div className="fields">
            <label>
              My callsign (digital)
              <input
                value={form.callsign}
                spellCheck={false}
                autoComplete="off"
                onChange={(e) => {
                  const callsign = [...e.target.value.toUpperCase()].filter((c) => /[A-Z0-9/-]/.test(c)).slice(0, CALLSIGN_LENGTH).join('')
                  update((f) => ({ ...f, callsign }))
                }}
              />
              <span className="hint">
                Up to {CALLSIGN_LENGTH} characters: A–Z, 0–9, "/" and "-". Sent in C4FM digital mode.
              </span>
              {error('callsign')}
            </label>
            <label>
              Opening message text
              <input
                value={form.openingText}
                spellCheck={false}
                autoComplete="off"
                onChange={(e) => {
                  const openingText = [...e.target.value]
                    .map(nameCharacter)
                    .filter((c): c is string => c !== null)
                    .slice(0, NAME_LENGTH)
                    .join('')
                  update((f) => ({ ...f, openingText }))
                }}
              />
              <span className="hint">Up to {NAME_LENGTH} characters, shown at power-on when the opening message is MSG.</span>
              {error('openingText')}
            </label>
          </div>
        </section>

        <MenuSections
          settings={MENU_SETTINGS}
          values={form.menu}
          errors={errors}
          onChange={(id, value) => update((f) => ({ ...f, menu: { ...f.menu, [id]: value } }))}
        />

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
        Settings not listed here (the VFO state, banks, DTMF memories, password, programmable keys…) are kept exactly
        as read.
      </p>
    </div>
  )
}
