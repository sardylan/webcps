import type { ReactNode } from 'react'
import { valueLabel, type MenuSetting } from '../codec/menu'

interface Props {
  settings: readonly MenuSetting[]
  /** Values as typed, by setting id: an option code or a number. */
  values: Readonly<Record<string, string>>
  /** Error messages, keyed `menu.<id>`. */
  errors: Readonly<Partial<Record<string, string>>>
  onChange: (id: string, text: string) => void
}

/** The Setup-menu settings of a radio, one table per menu group, in menu order. */
export function MenuSections({ settings, values, errors, onChange }: Props) {
  const groups = [...new Set(settings.map((s) => s.group))]
  return groups.map((group) => (
    <section key={group}>
      <h3>{group}</h3>
      <table className="menu-settings">
        <tbody>
          {settings
            .filter((m) => m.group === group)
            .map((m) => (
              <tr key={m.id}>
                <th scope="row">
                  <label htmlFor={`menu-${m.id}`}>{m.label}</label>
                  {m.note && <span className="hint note">{m.note}</span>}
                </th>
                <td>
                  {menuControl(m, values[m.id] ?? '', (text) => onChange(m.id, text))}
                  {errors[`menu.${m.id}`] && <span className="field-error">{errors[`menu.${m.id}`]}</span>}
                </td>
                <td className="muted mono">{m.where}</td>
              </tr>
            ))}
        </tbody>
      </table>
    </section>
  ))
}

/** The control of a menu setting: a list of its options, or a number field. */
function menuControl(m: MenuSetting, text: string, onChange: (text: string) => void): ReactNode {
  if (m.values.kind === 'number') {
    return (
      <span className="number">
        <input
          id={`menu-${m.id}`}
          inputMode="numeric"
          value={text}
          onChange={(e) => onChange(e.target.value.replace(/\D/g, '').slice(0, 3))}
        />{' '}
        <span className="muted">
          {m.values.min}–{m.values.max} {m.values.unit}
        </span>
      </span>
    )
  }
  const known = m.values.options.some((o) => String(o.code) === text)
  return (
    <select id={`menu-${m.id}`} value={text} onChange={(e) => onChange(e.target.value)}>
      {m.values.options.map((o) => (
        <option key={o.code} value={o.code}>
          {o.label}
        </option>
      ))}
      {!known && <option value={text}>{valueLabel(m, Number(text))} (as read)</option>}
    </select>
  )
}
