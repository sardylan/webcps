import type { ReactNode } from 'react'
import type { MenuSetting } from '../codec/menu'
import type { Message } from '../codec/result'
import { textOf, tr } from '../i18n'

interface Props {
  settings: readonly MenuSetting[]
  /** Values as typed, by setting id: an option code or a number. */
  values: Readonly<Record<string, string>>
  /** Error messages, keyed `menu.<id>`. */
  errors: Readonly<Partial<Record<string, Message>>>
  onChange: (id: string, text: string) => void
}

/** The Setup-menu settings of a radio, one table per menu group, in menu order. */
export function MenuSections({ settings, values, errors, onChange }: Props) {
  const groups = [...new Set(settings.map((s) => s.group))]
  const errorOf = (id: string) => {
    const error = errors[`menu.${id}`]
    return error && <span className="field-error">{textOf(error)}</span>
  }
  return groups.map((group) => (
    <section key={group}>
      <h3>{tr(group)}</h3>
      <table className="menu-settings">
        <tbody>
          {settings
            .filter((m) => m.group === group)
            .map((m) => (
              <tr key={m.id}>
                <th scope="row">
                  <label htmlFor={`menu-${m.id}`}>{tr(m.label)}</label>
                  {m.note && <span className="hint note">{tr(m.note)}</span>}
                </th>
                <td>
                  {menuControl(m, values[m.id] ?? '', (text) => onChange(m.id, text))}
                  {errorOf(m.id)}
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
    const digits = Math.max(3, String(m.values.max).length)
    return (
      <span className="number">
        <input
          id={`menu-${m.id}`}
          inputMode="numeric"
          value={text}
          onChange={(e) => onChange(e.target.value.replace(/\D/g, '').slice(0, digits))}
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
          {textOf(o.label)}
        </option>
      ))}
      {!known && <option value={text}>{tr('value.codeAsRead', { code: text })}</option>}
    </select>
  )
}
