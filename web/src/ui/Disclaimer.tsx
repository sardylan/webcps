import { useEffect, useRef } from 'react'
import { Trans, useTranslation } from 'react-i18next'
import { disclaimerAccepted, rememberDisclaimerAccepted } from './disclaimerStorage'

interface Props {
  /** False the first time: the dialog then closes only through "I understand". */
  accepted: boolean
  onClose: () => void
}

/** The disclaimer: the software comes as is, and using it is at the user's own risk. */
export function Disclaimer({ accepted, onClose }: Props) {
  const { t, i18n } = useTranslation()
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
          <h2 id="disclaimer-title">{t('disclaimer.title')}</h2>
        </header>
        <p>
          <Trans i18nKey="disclaimer.asIs" />
        </p>
        <p>
          <Trans i18nKey="disclaimer.damage" />
        </p>
        <ul>
          <li>{t('disclaimer.tested')}</li>
          <li>{t('disclaimer.transmitting')}</li>
          <li>{t('disclaimer.trademarks')}</li>
        </ul>
        {i18n.language !== 'en' && <p className="hint">{t('disclaimer.translated')}</p>}
        <footer>
          <button type="submit" className="primary" autoFocus>
            {t('disclaimer.accept')}
          </button>
        </footer>
      </form>
    </dialog>
  )
}
