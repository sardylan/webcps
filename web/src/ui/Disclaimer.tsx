import { useEffect, useRef } from 'react'
import { disclaimerAccepted, rememberDisclaimerAccepted } from './disclaimerStorage'

interface Props {
  /** False the first time: the dialog then closes only through "I understand". */
  accepted: boolean
  onClose: () => void
}

/** The disclaimer: the software comes as is, and using it is at the user's own risk. */
export function Disclaimer({ accepted, onClose }: Props) {
  const dialog = useRef<HTMLDialogElement>(null)

  useEffect(() => {
    dialog.current?.showModal()
  }, [])

  return (
    <dialog
      ref={dialog}
      className="editor disclaimer"
      onClose={() => {
        // Not accepted yet: it comes back. The browser may close it on Escape even when the
        // cancel event is refused (no click on the page yet).
        if (!accepted && !disclaimerAccepted()) {
          dialog.current?.showModal()
        } else {
          onClose()
        }
      }}
      onCancel={(e) => {
        // Escape does not skip it the first time.
        if (!accepted) {
          e.preventDefault()
        }
      }}
      aria-labelledby="disclaimer-title"
    >
      <form
        method="dialog"
        onSubmit={() => {
          rememberDisclaimerAccepted()
        }}
      >
        <header>
          <h2 id="disclaimer-title">Disclaimer</h2>
        </header>
        <p>
          This software is provided <strong>“as is”</strong>, without warranty of any kind, express or implied, including
          but not limited to the warranties of merchantability, fitness for a particular purpose and non-infringement.
        </p>
        <p>
          The authors take <strong>no responsibility for any damage</strong> arising from its use: to radios or other
          equipment, loss or corruption of memory channels, settings or files, or any other direct or indirect damage.
          You use it entirely at your own risk.
        </p>
        <ul>
          <li>
            Reading and writing were tested on a few radios only. Writing to a radio replaces its memory and may reset
            it: save a copy of your radio's memory first.
          </li>
          <li>You are responsible for transmitting only on frequencies and with settings your licence allows.</li>
          <li>
            This project is not affiliated with, endorsed or supported by any radio manufacturer. The names of the
            brands and radios are trademarks of their owners.
          </li>
        </ul>
        <footer>
          <button type="submit" className="primary" autoFocus>
            I understand
          </button>
        </footer>
      </form>
    </dialog>
  )
}
