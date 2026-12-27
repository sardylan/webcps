import { textOf, tr } from '../../../i18n'
import { useItems } from '../../../ui/items'
import type { SettingsPanelProps } from '../../../ui/model'
import { TextField } from '../../../ui/TextField'
import { rowItems } from '../codec/arrange'
import type { D878Image } from '../codec/image'
import type { Cell, RowTable } from '../codec/rows'
import { arranged } from './arranging'

type Props = SettingsPanelProps<D878Image> & { table: RowTable }

/** A table of small records (codec/rowTables.ts): each row is one, and each cell is stored when it is left. */
export function RowsPanel({ image, loaded, table, onSave, onTyped }: Props) {
  const { add } = table
  const used = table.used(image)
  const free = Array.from({ length: table.count }, (_, place) => place).find((place) => !used.includes(place))
  const rows = used.map((place) => ({ place, name: textOf(table.rowName?.(place) ?? String(place + 1)), cells: table.cells(image, place) }))
  const options = arranged({ image, loaded, kind: rowItems(table), places: used, onSave })
  const items = useItems({
    ...options,
    label: (i) => rows[i]?.name ?? '',
    ...(add
      ? {
          add: {
            label: tr('anytone/d878uvii:entries.add'),
            typed: free !== undefined && free > (used.at(-1) ?? -1),
            onAdd: free === undefined ? null : () => onSave(add(image, free, crypto.getRandomValues(new Uint8Array(32)))),
          },
        }
      : // These places always exist, such as the ones of the hot keys: they can only be changed and put back.
        { groupOf: () => null, onOrder: undefined, clear: undefined }),
  })

  const field = (cell: Cell, row: string) => {
    const label = `${textOf(cell.label)}, ${row}`
    return 'options' in cell ? (
      <select aria-label={label} value={cell.value} onChange={(e) => onSave(cell.write(Number(e.target.value)))}>
        {cell.options.map(([code, name]) => (
          <option key={code} value={code}>
            {textOf(name)}
          </option>
        ))}
        {!cell.options.some(([code]) => code === cell.value) && <option value={cell.value}>{tr('value.codeAsRead', { code: cell.value })}</option>}
      </select>
    ) : (
      <TextField label={label} value={cell.value} character={cell.character} max={cell.max} write={cell.write} onSave={onSave} onTyped={onTyped} />
    )
  }

  return (
    <div className="settings-panel">
      <h2>{tr(`anytone/d878uvii:rowsTitle.${table.id}`)}</h2>
      <p className="hint">{tr(`anytone/d878uvii:rowsAbout.${table.id}`)}</p>
      {items.bar}
      {rows.length > 0 && (
        <div className="wide">
          <table className={`channels rows-${table.id}`}>
            <thead>
              <tr>
                {add && items.heading}
                <th scope="col">{tr('anytone/d878uvii:entries.number')}</th>
                {rows[0]?.cells.map((cell) => (
                  <th key={textOf(cell.label)} scope="col">
                    {textOf(cell.label)}
                  </th>
                ))}
                {add && <th scope="col">{tr('channels.actions')}</th>}
              </tr>
            </thead>
            <tbody>
              {rows.map(({ place, name, cells }, i) => (
                <tr key={place} {...items.row(i)}>
                  {add && items.pick(i)}
                  <th scope="row">{name}</th>
                  {cells.map((cell) => (
                    <td key={textOf(cell.label)}>{field(cell, name)}</td>
                  ))}
                  {add && <td>{items.actions(i)}</td>}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {add && <p className="count-line">{tr('anytone/d878uvii:entries.shown', { shown: used.length, total: used.length, max: table.count })}</p>}
    </div>
  )
}
