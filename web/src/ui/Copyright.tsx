import { useTranslation } from 'react-i18next'

/** The licence, at the end of every page's footer (README, License). */
export function Copyright() {
  const { t } = useTranslation()
  return (
    <span className="copyright">
      {t('site.licence')}{' '}
      <a href="https://www.gnu.org/licenses/agpl-3.0.html" target="_blank" rel="noreferrer">
        AGPL-3.0-or-later
      </a>
    </span>
  )
}
