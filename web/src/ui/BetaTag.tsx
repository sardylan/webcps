import { useTranslation } from 'react-i18next'
import type { Device } from '../devices'

/** Marks a radio that is still being tried, after its name. */
export function BetaTag({ device }: { device: Device }) {
  const { t } = useTranslation()
  return (
    device.status === 'beta' && (
      <span className="beta-tag" title={t('site.betaTitle')}>
        {t('site.beta')}
      </span>
    )
  )
}
