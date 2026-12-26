import type { HTMLAttributes, ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { formatMhz } from '../codec/frequency'
import type { ChannelView } from './model'

interface Props {
  rows: readonly ChannelView[]
  changed: ReadonlySet<number>
  slotLabel: (slot: number) => string
  onEdit: (slot: number) => void
  /** Missing for a radio whose channels cannot be switched off. */
  onToggle?: (slot: number, enabled: boolean) => void
  /** What else can be done with a channel, at the end of its row. */
  actions?: (slot: number) => ReactNode
  rowProps?: (slot: number) => HTMLAttributes<HTMLTableRowElement>
}

export function ChannelTable({ rows, changed, slotLabel, onEdit, onToggle, actions, rowProps }: Props) {
  const { t } = useTranslation()
  return (
    <table className="channels">
      <thead>
        <tr>
          {onToggle && <th scope="col">{t('channels.on')}</th>}
          <th scope="col">{t('channels.channel')}</th>
          <th scope="col">{t('channels.name')}</th>
          <th scope="col" className="num">
            {t('channels.rx')}
          </th>
          <th scope="col">{t('channels.shift')}</th>
          <th scope="col">{t('channels.squelch')}</th>
          <th scope="col">{t('channels.power')}</th>
          <th scope="col">{t('channels.skip')}</th>
          <th scope="col">{t('channels.step')}</th>
          <th scope="col">{t('channels.mode')}</th>
          {actions && <th scope="col">{t('channels.actions')}</th>}
        </tr>
      </thead>
      <tbody>
        {rows.map((c) => (
          <tr key={c.slot} {...rowProps?.(c.slot)} className={[c.used ? '' : 'disabled', changed.has(c.slot) ? 'changed' : ''].join(' ')}>
            {onToggle && (
              <td>
                <input
                  type="checkbox"
                  checked={c.used}
                  disabled={c.fixed}
                  aria-label={t('channels.enabled', { channel: slotLabel(c.slot) })}
                  onChange={(e) => onToggle(c.slot, e.target.checked)}
                />
              </td>
            )}
            <th scope="row">
              <button type="button" className="link" onClick={() => onEdit(c.slot)}>
                {slotLabel(c.slot)}
              </button>
              {changed.has(c.slot) && <span className="dot" title={t('channels.changed')} aria-label={t('channels.changed')} />}
            </th>
            <td className="name">{c.name}</td>
            <td className="num">{formatMhz(c.rxHz)}</td>
            <td>{c.shift}</td>
            <td>{c.squelch}</td>
            <td>{c.power}</td>
            <td>{c.skip}</td>
            <td>{c.step}</td>
            <td>{c.mode}</td>
            {actions && <td>{actions(c.slot)}</td>}
          </tr>
        ))}
      </tbody>
    </table>
  )
}
