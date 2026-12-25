import { useState } from 'react'
import { BRANDS, devicePath, type Brand } from '../devices'
import { browserSerialSupport } from '../serial/support'
import { DeviceImage } from './DeviceImage'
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
  /** The radio opened last, marked in the list. */
  const [last] = useState(() => readSettings().device)
  const [brand, setBrand] = useState<Brand | null>(initialBrand ?? null)
  const [search, setSearch] = useState('')
  const serial = browserSerialSupport()
  const devices = searchDevices(search).filter((d) => brand === null || d.brand.id === brand.id)

  return (
    <div className="app">
      <header className="topbar">
        <div className="title">
          <SiteTitle root="./" />
        </div>
        {!serial.available && <p className="serial-warning">{serial.reason}</p>}
      </header>
      <main className="home">
        <h1>Choose your {brand ? `${brand.name} ` : ''}radio</h1>
        <p className="muted">Files are read and changed in this browser only: they are never uploaded anywhere.</p>
        <RadioSearch
          onSearch={(query) => {
            setSearch(query)
            // A search looks in every brand.
            if (query !== '') setBrand(null)
          }}
        />
        <div className="brands" role="group" aria-label="Brand">
          {[null, ...BRANDS].map((b) => (
            <button key={b?.id ?? ''} type="button" aria-pressed={b === brand} onClick={() => setBrand(b)}>
              {b?.name ?? 'All'}
            </button>
          ))}
        </div>
        <p className="muted" role="status">
          {devices.length === 0 && `No ${brand ? `${brand.name} ` : ''}radio matches “${search}”.`}
        </p>
        <ul className="devices">
          {devices.map((device) => {
            const content = (
              <>
                <DeviceImage shape={device.shape} />
                <span className="device-name">{deviceLabel(device)}</span>
                <span className="device-kind">{device.kind}</span>
                <span className="device-summary">{device.summary}</span>
              </>
            )
            return (
              <li key={device.id}>
                {device.status === 'ready' ? (
                  <a className={`device ${device.id === last ? 'last' : ''}`} href={`./${devicePath(device)}`}>
                    {content}
                    {device.id === last && <span className="device-badge">last used</span>}
                  </a>
                ) : (
                  <div className="device planned">
                    {content}
                    <span className="device-badge">coming soon</span>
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
