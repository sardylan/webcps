import { useEffect, useRef, type ReactNode } from 'react'

interface Props {
  title: string
  children: ReactNode
  /** What the button that goes on says; the other one, chosen by Escape too, is `cancel`. */
  confirm: string
  cancel: string
  onConfirm: () => void
  onCancel: () => void
}

/** Asks before something that loses the user's work. */
export function ConfirmDialog({ title, children, confirm, cancel, onConfirm, onCancel }: Props) {
  const dialog = useRef<HTMLDialogElement>(null)

  useEffect(() => {
    dialog.current?.showModal()
  }, [])

  return (
    <dialog ref={dialog} className="editor confirm" onClose={onCancel} aria-labelledby="confirm-title" aria-describedby="confirm-text">
      <form
        method="dialog"
        onSubmit={(e) => {
          e.preventDefault()
          onConfirm()
        }}
      >
        <header>
          <h2 id="confirm-title">{title}</h2>
        </header>
        <div id="confirm-text">{children}</div>
        <footer>
          <button
            type="button"
            autoFocus
            onClick={() => {
              dialog.current?.close()
              // The close event comes later: a click before it would be lost.
              onCancel()
            }}
          >
            {cancel}
          </button>
          <button type="submit" className="primary danger-fill">
            {confirm}
          </button>
        </footer>
      </form>
    </dialog>
  )
}
