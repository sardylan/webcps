import { useEffect, useState, type ReactNode } from 'react'
import type { RadioImage } from '../codec/image'
import { MENU_SETTINGS } from '../codec/menuSettings'
import type { Message } from '../../../codec/result'
import { textOf, tr } from '../../../i18n'
import { AprsSymbolField } from '../../../ui/aprs/AprsSymbolField'
import { MenuSections } from '../../../ui/MenuSections'
import {
  APRS_CALLSIGN_LENGTH,
  DIGITAL_CALLSIGN_LENGTH,
  readSettingsEdit,
  shownSettings,
  SMART_FIELDS,
  SMART_PROFILE_COUNT,
  validateSettings,
  type SettingsEdit,
  type SettingsErrors,
} from '../codec/radioSettings'

interface Props {
  image: RadioImage
  /** True when the settings differ from the loaded image. */
  changed: boolean
  /** Applies the edit to the image; returns what is wrong, or null when done. */
  onSave: (edit: SettingsEdit) => Message | null
  onTyped: (typed: boolean) => void
  onRevert: () => void
}

/** The form keeps the numbers as typed, so a field can be emptied while typing. */
interface Form {
  digitalCallsign: string
  aprsCallsign: string
  /** "" for none. */
  aprsSsid: string
  symbols: string[]
  smartBeaconing: string[][]
  /** Menu settings by id: an option code or a number, as text. */
  menu: Record<string, string>
}

const formOf = (edit: SettingsEdit): Form => ({
  digitalCallsign: edit.digitalCallsign,
  aprsCallsign: edit.aprsCallsign,
  aprsSsid: edit.aprsSsid === null ? '' : String(edit.aprsSsid),
  symbols: [...edit.symbols],
  smartBeaconing: edit.smartBeaconing.map((profile) => profile.map(String)),
  menu: Object.fromEntries(Object.entries(edit.menu).map(([id, value]) => [id, String(value)])),
})

const number = (text: string): number => (/^\d+$/.test(text) ? Number(text) : Number.NaN)

const editOfForm = (form: Form): SettingsEdit => ({
  digitalCallsign: form.digitalCallsign,
  aprsCallsign: form.aprsCallsign,
  aprsSsid: form.aprsSsid === '' ? null : number(form.aprsSsid),
  symbols: form.symbols,
  smartBeaconing: form.smartBeaconing.map((profile) => profile.map(number)),
  menu: Object.fromEntries(Object.entries(form.menu).map(([id, text]) => [id, number(text)])),
})

/** Upper case, only the allowed characters, up to the length: invalid input is blocked as typed. */
const callsign = (text: string, allowed: RegExp, length: number): string =>
  [...text.toUpperCase()].filter((c) => allowed.test(c)).slice(0, length).join('')

/** The name of a symbol: Icon 1, 2 and 3, then User. */
const symbolName = (i: number): string => (i < 3 ? tr('yaesu/ftm100d:settings.icon', { number: i + 1 }) : tr('yaesu/ftm100d:settings.userSymbol'))

// The settings are edited here as decoded with the settings map (menuSettings.ts):
// the callsigns, symbols and SmartBeaconing profiles, then every Setup-menu setting
// (codec/menuSettings.ts). The operating state is only shown.
export function SettingsPanel({ image, changed, onSave, onTyped, onRevert }: Props) {
  const [form, setForm] = useState<Form>(() => formOf(readSettingsEdit(image)))
  const [errors, setErrors] = useState<SettingsErrors>({})
  const [saveError, setSaveError] = useState<Message | null>(null)
  const edited = JSON.stringify(form) !== JSON.stringify(formOf(readSettingsEdit(image)))

  useEffect(() => {
    onTyped(edited)
    return () => onTyped(false)
  }, [edited, onTyped])

  const update = (change: (f: Form) => Form) => {
    setForm(change)
    setSaveError(null)
  }

  const setSymbol = (i: number, value: string) => update((f) => ({ ...f, symbols: f.symbols.map((s, j) => (j === i ? value : s)) }))

  const save = () => {
    const edit = editOfForm(form)
    const found = validateSettings(edit, readSettingsEdit(image))
    setErrors(found)
    if (Object.keys(found).length === 0) {
      setSaveError(onSave(edit))
    }
  }

  const error = (key: string): ReactNode => {
    const found = errors[key]
    return found && <span className="field-error">{textOf(found)}</span>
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
          <h3>{tr('yaesu/ftm100d:settings.callsigns')}</h3>
          <div className="fields">
            <label>
              {tr('yaesu/ftm100d:settings.digitalCallsign')}
              <input
                value={form.digitalCallsign}
                spellCheck={false}
                autoComplete="off"
                onChange={(e) => {
                  const digitalCallsign = callsign(e.target.value, /[A-Z0-9/-]/, DIGITAL_CALLSIGN_LENGTH)
                  update((f) => ({ ...f, digitalCallsign }))
                }}
              />
              <span className="hint">
                {tr('yaesu:settings.callsignHint', { max: DIGITAL_CALLSIGN_LENGTH })}
              </span>
              {error('digitalCallsign')}
            </label>
            <div className="pair">
              <label>
                {tr('yaesu/ftm100d:settings.aprsCallsign')}
                <input
                  value={form.aprsCallsign}
                  spellCheck={false}
                  autoComplete="off"
                  onChange={(e) => {
                    const aprsCallsign = callsign(e.target.value, /[A-Z0-9]/, APRS_CALLSIGN_LENGTH)
                    update((f) => ({ ...f, aprsCallsign }))
                  }}
                />
                <span className="hint">{tr('yaesu/ftm100d:settings.aprsCallsignHint', { max: APRS_CALLSIGN_LENGTH })}</span>
                {error('aprsCallsign')}
              </label>
              <label>
                SSID
                <select value={form.aprsSsid} onChange={(e) => update((f) => ({ ...f, aprsSsid: e.target.value }))}>
                  <option value="">{tr('value.none')}</option>
                  {Array.from({ length: 15 }, (_, i) => i + 1).map((n) => (
                    <option key={n} value={n}>
                      -{n}
                    </option>
                  ))}
                  {form.aprsSsid !== '' && !(number(form.aprsSsid) >= 1 && number(form.aprsSsid) <= 15) && (
                    <option value={form.aprsSsid}>{tr('value.code', { code: form.aprsSsid })}</option>
                  )}
                </select>
                {error('aprsSsid')}
              </label>
            </div>
          </div>
        </section>

        <section>
          <h3>{tr('yaesu/ftm100d:settings.symbols')}</h3>
          <div className="fields symbols">
            {form.symbols.map((symbol, i) => (
              <div key={i} role="group" aria-label={symbolName(i)}>
                <label>
                  {symbolName(i)}
                  <input
                    className="mono"
                    value={symbol}
                    maxLength={2}
                    spellCheck={false}
                    autoComplete="off"
                    onChange={(e) => {
                      const value = [...e.target.value].filter((c) => c >= '!' && c <= '~').join('').slice(0, 2)
                      setSymbol(i, value)
                    }}
                  />
                  {error(`symbols.${i}`)}
                </label>
                <AprsSymbolField
                  character={symbol.charAt(0)}
                  symbol={symbol.charAt(1)}
                  onChoose={(character, chosen) => setSymbol(i, character + chosen)}
                />
              </div>
            ))}
          </div>
          <p className="hint">
            {tr('yaesu/ftm100d:settings.symbolsHint')}
          </p>
        </section>

        <section>
          <h3>10-23 SmartBeaconing</h3>
          <table className="smart">
            <thead>
              <tr>
                <th scope="col">{tr('yaesu/ftm100d:settings.value')}</th>
                {Array.from({ length: SMART_PROFILE_COUNT }, (_, p) => (
                  <th key={p} scope="col">
                    {tr('yaesu/ftm100d:settings.type', { number: p + 1 })}
                  </th>
                ))}
                <th scope="col">{tr('yaesu/ftm100d:settings.range')}</th>
              </tr>
            </thead>
            <tbody>
              {SMART_FIELDS.map((field, f) => (
                <tr key={field.key}>
                  <th scope="row">{tr(`yaesu/ftm100d:smart.${field.key}`)}</th>
                  {form.smartBeaconing.map((profile, p) => (
                    <td key={p}>
                      <input
                        inputMode="numeric"
                        aria-label={tr('yaesu/ftm100d:settings.smartCell', { value: tr(`yaesu/ftm100d:smart.${field.key}`), number: p + 1 })}
                        value={profile[f] ?? ''}
                        onChange={(e) => {
                          const value = e.target.value.replace(/\D/g, '').slice(0, 3)
                          update((form) => ({
                            ...form,
                            smartBeaconing: form.smartBeaconing.map((pr, q) =>
                              q === p ? pr.map((v, g) => (g === f ? value : v)) : pr,
                            ),
                          }))
                        }}
                      />
                      {error(`smartBeaconing.${p}.${f}`)}
                    </td>
                  ))}
                  <td className="muted">
                    {field.min}–{field.max} {field.unit}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="hint">{tr('yaesu/ftm100d:settings.speedHint')}</p>
        </section>

        <MenuSections
          settings={MENU_SETTINGS}
          values={form.menu}
          errors={errors}
          onChange={(id, value) => update((f) => ({ ...f, menu: { ...f.menu, [id]: value } }))}
        />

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
              setForm(formOf(readSettingsEdit(image)))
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

      <section className="shown">
        <h3>{tr('yaesu/ftm100d:settings.state')}</h3>
        <p className="hint">
          {tr('yaesu/ftm100d:settings.stateHint')}
        </p>
        {shownSettings(image).map((group) => (
          <table key={group.title} className="shown-settings">
            <caption>{tr(group.title)}</caption>
            <tbody>
              {group.settings.map((s) => (
                <tr key={s.where}>
                  <th scope="row">{textOf(s.label)}</th>
                  <td>{textOf(s.value)}</td>
                  <td className="muted mono">{s.where}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ))}
      </section>
    </div>
  )
}
