import { textOf, tr } from '../../../i18n'
import type { SettingsPanelProps } from '../../../ui/model'
import { areasChanged, copyAreas, type D878Image } from '../codec/image'
import type { Cell, RowTable } from '../codec/rows'
import { TextField } from './TextField'

type Props = SettingsPanelProps<D878Image> & { table: RowTable }

/** A table of small records (codec/rowTables.ts): each row is one, and each cell is stored when it is left. */
export function RowsPanel({ image, loaded, table, onSave, onTyped }: Props) {
  const used = table.used(image)
  const kept = table.kept?.(image)
  const free = Array.from({ length: table.count }, (_, place) => place).find((place) => !used.includes(place))
  const rows = used.map((place) => ({ place, name: textOf(table.rowName?.(place) ?? String(place + 1)), cells: table.cells(image, place) }))
  const changed = areasChanged(loaded, image, table.areas)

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
      {(table.add || changed) && (
        <div className="toolbar">
          {table.add && (
            <button
              type="button"
              disabled={free === undefined}
              onClick={() => {
                if (free !== undefined && table.add) onSave(table.add(image, free, crypto.getRandomValues(new Uint8Array(32))))
              }}
            >
              {tr('anytone/d878uvii:entries.add')}
            </button>
          )}
          {changed && (
            <button type="button" onClick={() => onSave(copyAreas(image, loaded, table.areas))}>
              {tr('channel.revert')}
            </button>
          )}
        </div>
      )}
      {rows.length > 0 && (
        <div className="wide">
          <table className={`channels rows-${table.id}`}>
            <thead>
              <tr>
                <th scope="col">{tr('anytone/d878uvii:entries.number')}</th>
                {rows[0]?.cells.map((cell) => (
                  <th key={textOf(cell.label)} scope="col">
                    {textOf(cell.label)}
                  </th>
                ))}
                {table.remove && <th scope="col">{tr('channels.actions')}</th>}
              </tr>
            </thead>
            <tbody>
              {rows.map(({ place, name, cells }) => (
                <tr key={place}>
                  <th scope="row">{name}</th>
                  {cells.map((cell) => (
                    <td key={textOf(cell.label)}>{field(cell, name)}</td>
                  ))}
                  {table.remove && (
                    <td>
                      <button
                        type="button"
                        disabled={kept?.has(place)}
                        title={tr(kept?.has(place) ? 'anytone/d878uvii:entries.inUse' : 'anytone/d878uvii:rows.remove', { number: name })}
                        aria-label={tr('anytone/d878uvii:rows.remove', { number: name })}
                        onClick={() => table.remove && onSave(table.remove(image, place))}
                      >
                        ×
                      </button>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {table.add && <p className="count-line">{tr('anytone/d878uvii:entries.shown', { shown: used.length, total: used.length, max: table.count })}</p>}
    </div>
  )
}
