import { formatMhz } from '../codec/frequency'
import type { ChannelView } from './model'

interface Props {
  rows: readonly ChannelView[]
  changed: ReadonlySet<number>
  slotLabel: (slot: number) => string
  onEdit: (slot: number) => void
  onToggle: (slot: number, enabled: boolean) => void
}

export function ChannelTable({ rows, changed, slotLabel, onEdit, onToggle }: Props) {
  return (
    <table className="channels">
      <thead>
        <tr>
          <th scope="col">On</th>
          <th scope="col">Channel</th>
          <th scope="col">Name</th>
          <th scope="col" className="num">
            RX MHz
          </th>
          <th scope="col">Shift / TX</th>
          <th scope="col">Squelch</th>
          <th scope="col">Power</th>
          <th scope="col">Skip</th>
          <th scope="col">Step</th>
          <th scope="col">Mode</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((c) => (
          <tr key={c.slot} className={[c.used ? '' : 'disabled', changed.has(c.slot) ? 'changed' : ''].join(' ')}>
            <td>
              <input
                type="checkbox"
                checked={c.used}
                disabled={c.fixed}
                aria-label={`${slotLabel(c.slot)} enabled`}
                onChange={(e) => onToggle(c.slot, e.target.checked)}
              />
            </td>
            <th scope="row">
              <button type="button" className="link" onClick={() => onEdit(c.slot)}>
                {slotLabel(c.slot)}
              </button>
              {changed.has(c.slot) && <span className="dot" title="changed" aria-label="changed" />}
            </th>
            <td className="name">{c.name}</td>
            <td className="num">{formatMhz(c.rxHz)}</td>
            <td>{c.shift}</td>
            <td>{c.squelch}</td>
            <td>{c.power}</td>
            <td>{c.skip}</td>
            <td>{c.step}</td>
            <td>{c.mode}</td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}
