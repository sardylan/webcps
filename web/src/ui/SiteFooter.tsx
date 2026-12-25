import { useState, type ReactNode } from 'react'
import { Copyright } from './Copyright'
import { Disclaimer } from './Disclaimer'
import { disclaimerAccepted } from './disclaimerStorage'

interface Props {
  /** What the page adds, such as the file being edited. */
  children?: ReactNode
}

/**
 * The footer of every page, with the disclaimer: shown on whichever page is opened first, until
 * accepted once, and again from its link.
 */
export function SiteFooter({ children }: Props) {
  const [accepted, setAccepted] = useState(disclaimerAccepted)
  const [showDisclaimer, setShowDisclaimer] = useState(() => !disclaimerAccepted())

  return (
    <>
      <footer className="footer">
        <span>WebCPS {__APP_VERSION__}</span>
        <span>Files stay in your browser.</span>
        <button type="button" className="link" onClick={() => setShowDisclaimer(true)}>
          Disclaimer
        </button>
        {children}
        <a className="source" href="https://github.com/sardylan/webcps" target="_blank" rel="noreferrer">
          Source code on GitHub
        </a>
        <Copyright />
      </footer>
      {showDisclaimer && (
        <Disclaimer
          accepted={accepted}
          onClose={() => {
            setAccepted(disclaimerAccepted())
            setShowDisclaimer(false)
          }}
        />
      )}
    </>
  )
}
