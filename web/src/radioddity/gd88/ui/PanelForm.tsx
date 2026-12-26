import { useEffect, type ReactNode } from 'react'
import { tr } from '../../../i18n'

interface Props {
  /** True when something is typed and not saved yet. */
  edited: boolean
  /** True when the image differs from the loaded one. */
  changed: boolean
  onTyped: (typed: boolean) => void
  onRevert: () => void
  onDiscard: () => void
  onSave: () => void
  children: ReactNode
}

/** The form around each tab of settings: its fields, and the buttons that save or drop what was typed. */
export function PanelForm({ edited, changed, onTyped, onRevert, onDiscard, onSave, children }: Props) {
  useEffect(() => {
    onTyped(edited)
    return () => onTyped(false)
  }, [edited, onTyped])

  return (
    <div className="settings-panel">
      <form
        onSubmit={(e) => {
          e.preventDefault()
          onSave()
        }}
      >
        {children}
        <footer>
          {changed && (
            <button type="button" onClick={onRevert}>
              {tr('settings.revert')}
            </button>
          )}
          <button type="button" disabled={!edited} onClick={onDiscard}>
            {tr('settings.discard')}
          </button>
          <button type="submit" className="primary" disabled={!edited}>
            {tr('settings.save')}
          </button>
        </footer>
      </form>
    </div>
  )
}
