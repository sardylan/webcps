import { tr } from '../../../i18n'
import { useItems } from '../../../ui/items'
import type { SettingsPanelProps } from '../../../ui/model'
import { TextField } from '../../../ui/TextField'
import { CONTACT_TYPES, readContacts, writeContact, type Contact } from '../codec/contact'
import { arrangeContacts, MAX_CONTACTS } from '../codec/contactOrder'
import type { Gd88Image } from '../codec/image'
import { NAME_LENGTH } from '../codec/name'

const nameCharacter = (c: string): string | null => (/^[ -~]$/.test(c) ? c : null)
const digit = (c: string): string | null => (/^\d$/.test(c) ? c : null)
const TYPES = Object.entries(CONTACT_TYPES)

// shortcut: every contact is drawn; draw only the visible ones if the page is slow near 2,000.
/** The contacts of the radio, each on a line. */
export function ContactsPanel({ image, changed, onSave, onTyped, onRevert }: SettingsPanelProps<Gd88Image>) {
  const contacts = readContacts(image)
  const ids = contacts.map((contact) => contact.id)
  const items = useItems({
    count: contacts.length,
    label: (i) => contacts[i]?.name ?? '',
    onOrder: (order) => onSave(arrangeContacts(image, order.map((i) => i + 1))),
    onRemove: (indexes) => onSave(arrangeContacts(image, ids.filter((_, i) => !indexes.includes(i)))),
    removeText: (indexes) => tr('radioddity/gd88:contacts.removeText', { count: indexes.length }),
    atLeast: 1,
    add: {
      label: tr('radioddity/gd88:contacts.add'),
      typed: true,
      onAdd: contacts.length >= MAX_CONTACTS ? null : () => onSave(arrangeContacts(image, [...ids, null])),
    },
    clear: { text: tr('radioddity/gd88:contacts.clearText'), onClear: () => onSave(arrangeContacts(image, [null])) },
    onRevert: changed ? onRevert : null,
  })
  const write = (contact: Contact, change: Partial<Contact>) => writeContact(image, { ...contact, ...change })

  return (
    <div className="settings-panel">
      {items.bar}
      <table className="channels">
        <thead>
          <tr>
            {items.heading}
            <th scope="col">{tr('radioddity/gd88:contacts.number')}</th>
            <th scope="col">{tr('channel.name')}</th>
            <th scope="col">{tr('radioddity/gd88:contacts.dmrId')}</th>
            <th scope="col">{tr('radioddity/gd88:contacts.type')}</th>
            <th scope="col">{tr('channels.actions')}</th>
          </tr>
        </thead>
        <tbody>
          {contacts.map((contact, i) => {
            const number = contact.id
            return (
              <tr key={number} {...items.row(i)}>
                {items.pick(i)}
                <th scope="row">{number}</th>
                <td>
                  <TextField
                    label={tr('radioddity/gd88:contacts.nameOf', { number })}
                    value={contact.name}
                    character={nameCharacter}
                    max={NAME_LENGTH}
                    write={(name) => write(contact, { name })}
                    onSave={onSave}
                    onTyped={onTyped}
                  />
                </td>
                <td>
                  <TextField
                    label={tr('radioddity/gd88:contacts.dmrIdOf', { number })}
                    value={String(contact.dmrId)}
                    character={digit}
                    max={8}
                    numeric
                    write={(dmrId) => write(contact, { dmrId: dmrId === '' ? Number.NaN : Number(dmrId) })}
                    onSave={onSave}
                    onTyped={onTyped}
                  />
                </td>
                <td>
                  <select
                    aria-label={tr('radioddity/gd88:contacts.typeOf', { number })}
                    value={contact.typeCode}
                    onChange={(e) => {
                      const result = write(contact, { typeCode: Number(e.target.value) })
                      if (result.ok) onSave(result.value)
                    }}
                  >
                    {TYPES.map(([type, code]) => (
                      <option key={code} value={code}>
                        {tr(`radioddity/gd88:contactType.${type}`)}
                      </option>
                    ))}
                    {!TYPES.some(([, code]) => code === contact.typeCode) && (
                      <option value={contact.typeCode}>{tr('value.codeAsRead', { code: contact.typeCode })}</option>
                    )}
                  </select>
                </td>
                <td>{items.actions(i)}</td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}
