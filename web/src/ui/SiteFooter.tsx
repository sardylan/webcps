import { useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Changelog } from './Changelog'
import { Copyright } from './Copyright'
import { Disclaimer } from './Disclaimer'
import { disclaimerAccepted } from './disclaimerStorage'
import { UpdateNotice } from './UpdateNotice'

interface Props {
  /** What the page adds, such as the file being edited. */
  children?: ReactNode
}

/**
 * The footer of every page, with the last changes and the disclaimer: shown on whichever page is opened first, until
 * accepted once, and again from its link.
 */
export function SiteFooter({ children }: Props) {
  const { t } = useTranslation()
  const [accepted, setAccepted] = useState(disclaimerAccepted)
  const [showChangelog, setShowChangelog] = useState(false)
  const [showDisclaimer, setShowDisclaimer] = useState(() => !disclaimerAccepted())

  return (
    <>
      <UpdateNotice />
      <footer className="footer">
        <span>WebCPS {__APP_VERSION__}</span>
        <span>{t('site.filesStay')}</span>
        <button type="button" className="link" onClick={() => setShowDisclaimer(true)}>
          {t('disclaimer.title')}
        </button>
        <button type="button" className="link" onClick={() => setShowChangelog(true)}>
          {t('changelog.title')}
        </button>
        {children}
        <a className="source" href="https://github.com/sardylan/webcps" target="_blank" rel="noreferrer">
          {t('site.source')}
        </a>
        <Copyright />
      </footer>
      {showChangelog && <Changelog onClose={() => setShowChangelog(false)} />}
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
