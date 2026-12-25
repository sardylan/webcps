import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { keepOffline } from '../offline'

/** Keeps the site for use without internet, and offers a new version when there is one: never by itself. */
export function UpdateNotice() {
  const { t } = useTranslation()
  const [update, setUpdate] = useState<(() => void) | null>(null)

  useEffect(() => {
    void keepOffline((ready) => setUpdate(() => ready))
  }, [])

  return (
    update && (
      <p className="notice info update" role="status">
        {t('update.ready')}
        <button type="button" className="primary" onClick={update}>
          {t('update.reload')}
        </button>
        <button type="button" className="link" onClick={() => setUpdate(null)} aria-label={t('update.later')}>
          ×
        </button>
      </p>
    )
  )
}
