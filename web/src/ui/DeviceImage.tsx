// Pictures of the radios for the home page: simple drawings of each kind of radio (a mobile
// transceiver, a handheld), made for this page. They follow the page's colours (app.css,
// `.device-art`), in light and dark mode.

import { useTranslation } from 'react-i18next'
import type { Device } from '../devices'

/** A mobile transceiver with its microphone. */
const Mobile = ({ label }: { label: string }) => (
  <svg viewBox="0 0 260 120" role="img" aria-label={label}>
    {/* Microphone on its coiled cord. */}
    <path className="line" d="M200 62c8 0 8 10 16 10s8-10 16-10 8 10 14 10" />
    <rect className="body" x="226" y="30" width="26" height="52" rx="10" />
    <rect className="key" x="232" y="40" width="14" height="6" rx="2" />
    <path className="line" d="M232 56h14M232 62h14M232 68h14" />
    {/* Front panel. */}
    <rect className="body" x="8" y="20" width="196" height="84" rx="10" />
    <circle className="knob" cx="36" cy="62" r="15" />
    <circle className="knob-cap" cx="36" cy="62" r="5" />
    <circle className="knob" cx="176" cy="62" r="15" />
    <circle className="knob-cap" cx="176" cy="62" r="5" />
    <rect className="screen" x="60" y="34" width="92" height="36" rx="4" />
    <path className="digits" d="M68 46h22M68 56h36M118 46h26M118 56h18" />
    <rect className="key" x="60" y="78" width="18" height="10" rx="3" />
    <rect className="key" x="84" y="78" width="18" height="10" rx="3" />
    <rect className="key" x="108" y="78" width="18" height="10" rx="3" />
    <rect className="key" x="132" y="78" width="20" height="10" rx="3" />
    <path className="line" d="M20 92h4M48 92h4M164 92h4M188 92h4" />
  </svg>
)

/** A handheld transceiver. */
const Handheld = ({ label }: { label: string }) => (
  <svg viewBox="0 0 120 120" role="img" aria-label={label}>
    <rect className="body" x="49" y="2" width="9" height="30" rx="4" />
    <rect className="knob" x="68" y="18" width="12" height="10" rx="3" />
    <rect className="body" x="36" y="26" width="50" height="90" rx="9" />
    <rect className="key" x="31" y="44" width="5" height="18" rx="2" />
    <rect className="screen" x="43" y="34" width="36" height="22" rx="3" />
    <path className="digits" d="M48 42h12M48 49h20" />
    <rect className="key" x="43" y="62" width="10" height="7" rx="2" />
    <rect className="key" x="56" y="62" width="10" height="7" rx="2" />
    <rect className="key" x="69" y="62" width="10" height="7" rx="2" />
    <g className="line">
      <path d="M45 78h6M58 78h6M71 78h6M45 87h6M58 87h6M71 87h6M45 96h6M58 96h6M71 96h6M45 105h6M58 105h6M71 105h6" />
    </g>
  </svg>
)

/** The picture of a radio. */
export function DeviceImage({ shape }: Pick<Device, 'shape'>) {
  const { t } = useTranslation()
  return (
    <span className="device-art">
      {shape === 'handheld' ? <Handheld label={t('home.handheld')} /> : <Mobile label={t('home.mobile')} />}
    </span>
  )
}
