import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { BRANDS, devicePath, OPEN_DEVICES, type Brand } from '../devices'
import { deviceText } from '../i18n'
import { browserSerialSupport } from '../serial/support'
import { BetaTag } from './BetaTag'
import { DeviceImage } from './DeviceImage'
import { LanguageSwitch } from './LanguageSwitch'
import { RadioSearch } from './RadioSearch'
import { deviceLabel, searchDevices } from './searching'
import { readSettings } from './settings'
import { SiteFooter } from './SiteFooter'
import { SiteTitle } from './SiteTitle'

interface Props {
  /** The brand selected when the page opens; all when missing. */
  initialBrand?: Brand
}

/** The home page: the user picks the radio to work on. A brand's page is the same, with the brand selected. */
export function Home({ initialBrand }: Props) {
  const { t } = useTranslation()
  /** The radio opened last, marked in the list. */
  const [last] = useState(() => readSettings().device)
  const [brand, setBrand] = useState<Brand | null>(initialBrand ?? null)
  const [search, setSearch] = useState('')
  const serial = browserSerialSupport()
  const devices = searchDevices(search).filter((d) => brand === null || d.brand.id === brand.id)

  const title = initialBrand ? t('home.brandTitle', { brand: initialBrand.name }) : t('home.title')
  useEffect(() => {
    document.title = title
  }, [title])

  return (
    <div className="app">
      <header className="topbar">
        <div className="title">
          <SiteTitle root="./" />
        </div>
        <div className="site-tools">
          {!serial.available && (
            <p className="serial-warning" title={serial.hint && t(serial.hint)}>
              {t(serial.reason)}
            </p>
          )}
          <LanguageSwitch />
        </div>
      </header>
      <main className="home">
        <h1>{brand ? t('home.chooseBrand', { brand: brand.name }) : t('home.choose')}</h1>
        <p className="muted">{t('site.private')}</p>
        <RadioSearch
          onSearch={(query) => {
            setSearch(query)
            // A search looks in every brand.
            if (query !== '') setBrand(null)
          }}
        />
        <div className="brands" role="group" aria-label={t('home.brand')}>
          {[null, ...BRANDS].map((b) => (
            <button key={b?.id ?? ''} type="button" aria-pressed={b === brand} onClick={() => setBrand(b)}>
              {b?.name ?? t('home.allBrands')}
            </button>
          ))}
        </div>
        <p className="muted" role="status">
          {devices.length === 0 && (brand ? t('home.noBrandMatch', { brand: brand.name, search }) : t('home.noMatch', { search }))}
        </p>
        <ul className="devices">
          {devices.map((device) => {
            const content = (
              <>
                <DeviceImage shape={device.shape} />
                <span className="device-name">
                  {deviceLabel(device)} <BetaTag device={device} />
                </span>
                <span className="device-kind">{deviceText(device, 'kind')}</span>
                <span className="device-summary">{deviceText(device, 'summary')}</span>
              </>
            )
            return (
              <li key={device.id}>
                {OPEN_DEVICES.includes(device) ? (
                  <a className={`device ${device.id === last ? 'last' : ''}`} href={`./${devicePath(device)}`}>
                    {content}
                    {device.id === last && <span className="device-badge">{t('home.lastUsed')}</span>}
                  </a>
                ) : (
                  <div className="device planned">
                    {content}
                    <span className="device-badge">{t('home.comingSoon')}</span>
                  </div>
                )}
              </li>
            )
          })}
        </ul>
      </main>
      <SiteFooter />
    </div>
  )
}
