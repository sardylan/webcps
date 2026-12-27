import { useState } from 'react'
import type { Message } from '../../../codec/result'
import { textOf, tr } from '../../../i18n'
import { filteredInput, fitText } from '../../../ui/fields'
import type { SettingsPanelProps } from '../../../ui/model'
import { moved } from '../../../codec/moved'
import { CONTACT_TYPES, readContacts, writeContact, type Contact } from '../codec/contact'
import { orderContacts } from '../codec/contactOrder'
import type { Gd88Image } from '../codec/image'
import { NAME_LENGTH } from '../codec/name'
import { PanelForm } from '../../../ui/PanelForm'
import { useMoveButtons, useReorder } from '../../../ui/reorder'

/** A contact as typed, with the number it has in the image: its place here may be another one. */
interface Row extends Omit<Contact, 'dmrId'> {
  dmrId: string
}

const rowsOf = (image: Gd88Image): Row[] => readContacts(image).map((c) => ({ ...c, dmrId: String(c.dmrId) }))
const same = (a: Row, b: Row | undefined): boolean => a.name === b?.name && a.dmrId === b.dmrId && a.typeCode === b.typeCode
const nameCharacter = (c: string): string | null => (/^[ -~]$/.test(c) ? c : null)
const digit = (c: string): string | null => (/^\d$/.test(c) ? c : null)
const TYPES = Object.entries(CONTACT_TYPES)

// shortcut: every contact is drawn; draw only the visible ones if typing is slow near 2,000.
/** The contacts of the radio, each on a line. */
export function ContactsPanel({ image, changed, onSave, onTyped, onRevert }: SettingsPanelProps<Gd88Image>) {
  const stored = rowsOf(image)
  const [rows, setRows] = useState(stored)
  const [errors, setErrors] = useState<ReadonlyMap<number, Message>>(new Map())
  const set = (id: number, change: Partial<Row>) => setRows((all) => all.map((row) => (row.id === id ? { ...row, ...change } : row)))

  const place = (from: number, to: number) => setRows((all) => moved(all, from, to))
  const drag = useReorder(place)
  const moveButtons = useMoveButtons(rows.length, place)
  const isMoved = rows.some((row, i) => row.id !== i + 1)

  const save = () => {
    const wrong = new Map<number, Message>()
    let next = image
    for (const row of rows) {
      if (!same(row, stored[row.id - 1])) {
        const result = writeContact(next, { ...row, dmrId: row.dmrId === '' ? Number.NaN : Number(row.dmrId) })
        if (result.ok) {
          next = result.value
        } else {
          wrong.set(row.id, result.error)
        }
      }
    }
    setErrors(wrong)
    if (wrong.size === 0) {
      if (isMoved) {
        next = orderContacts(next, rows.map((row) => row.id))
      }
      setRows(rowsOf(next))
      onSave(next)
    }
  }

  return (
    <PanelForm
      edited={isMoved || rows.some((row) => !same(row, stored[row.id - 1]))}
      changed={changed}
      onTyped={onTyped}
      onRevert={onRevert}
      onDiscard={() => {
        setRows(stored)
        setErrors(new Map())
      }}
      onSave={save}
    >
      <table className="channels">
        <thead>
          <tr>
            <th scope="col">{tr('radioddity/gd88:contacts.number')}</th>
            <th scope="col">{tr('channel.name')}</th>
            <th scope="col">{tr('radioddity/gd88:contacts.dmrId')}</th>
            <th scope="col">{tr('radioddity/gd88:contacts.type')}</th>
            <th scope="col">{tr('radioddity/gd88:contacts.order')}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row, i) => {
            const number = i + 1
            const error = errors.get(row.id)
            return (
              <tr key={row.id} {...drag.target(i)}>
                <th scope="row" title={tr('radioddity/gd88:contacts.drag')} {...drag.handle(i)}>
                  <span aria-hidden="true">⠿</span> {number}
                </th>
                <td>
                  <input
                    aria-label={tr('radioddity/gd88:contacts.nameOf', { number })}
                    value={row.name}
                    spellCheck={false}
                    autoComplete="off"
                    onChange={filteredInput((typed, caret) => fitText(typed, caret, nameCharacter, NAME_LENGTH), (name) => set(row.id, { name }))}
                  />
                  {error && (
                    <span className="field-error" role="alert">
                      {textOf(error)}
                    </span>
                  )}
                </td>
                <td>
                  <input
                    aria-label={tr('radioddity/gd88:contacts.dmrIdOf', { number })}
                    value={row.dmrId}
                    inputMode="numeric"
                    onChange={filteredInput((typed, caret) => fitText(typed, caret, digit, 8), (dmrId) => set(row.id, { dmrId }))}
                  />
                </td>
                <td>
                  <select
                    aria-label={tr('radioddity/gd88:contacts.typeOf', { number })}
                    value={row.typeCode}
                    onChange={(e) => set(row.id, { typeCode: Number(e.target.value) })}
                  >
                    {TYPES.map(([type, code]) => (
                      <option key={code} value={code}>
                        {tr(`radioddity/gd88:contactType.${type}`)}
                      </option>
                    ))}
                    {!TYPES.some(([, code]) => code === row.typeCode) && (
                      <option value={row.typeCode}>{tr('value.codeAsRead', { code: row.typeCode })}</option>
                    )}
                  </select>
                </td>
                <td>
                  <span className="row-actions">{moveButtons(i, row.name)}</span>
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </PanelForm>
  )
}
