import { useState } from 'react'
import { devicePath, type Brand } from '../devices'
import { browserSerialSupport } from '../serial/support'
import { DeviceImage } from './DeviceImage'
import { RadioSearch } from './RadioSearch'
import { deviceLabel, searchDevices } from './searching'
import { readSettings } from './settings'
import { SiteFooter } from './SiteFooter'
import { SiteTitle } from './SiteTitle'

interface Props {
  /** Lists only this brand's radios; null lists them all. */
  brand: Brand | null
}

/** The home page, and each brand's page: the user picks the radio to work on. */
export function Home({ brand }: Props) {
  /** The radio opened last, marked in the list. */
  const [last] = useState(() => readSettings().device)
  const [search, setSearch] = useState('')
  const serial = browserSerialSupport()
  const devices = searchDevices(search).filter((d) => brand === null || d.brand.id === brand.id)

  return (
    <div className="app">
      <header className="topbar">
        <div className="title">
          <SiteTitle root="./" />
        </div>
        {brand === null && !serial.available && <p className="serial-warning">{serial.reason}</p>}
      </header>
      <main className="home">
        <h1>Choose your {brand ? `${brand.name} ` : ''}radio</h1>
        <p className="muted">Files are read and changed in this browser only: they are never uploaded anywhere.</p>
        {brand === null && <RadioSearch onSearch={setSearch} />}
        <p className="muted" role="status">
          {devices.length === 0 && `No radio matches “${search}”.`}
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
