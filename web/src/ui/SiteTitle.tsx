import type { MouseEventHandler } from 'react'
import { useTranslation } from 'react-i18next'

interface Props {
  /** The site's root, relative to the page. */
  root: './' | '../'
  onClick?: MouseEventHandler<HTMLAnchorElement>
}

/** The site's name, at the upper left of every page: it goes back to the home page. */
export function SiteTitle({ root, onClick }: Props) {
  const { t } = useTranslation()
  return (
    <a className="site-title" href={root} title={t('site.home')} onClick={onClick}>
      WebCPS
    </a>
  )
}
