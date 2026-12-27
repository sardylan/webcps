// The brands and radios the application knows, shown on the home page. Each brand lists its own in
// <brand>/devices.ts.

import { ANYTONE, ANYTONE_DEVICES } from './anytone/devices.ts'
import { RADIODDITY, RADIODDITY_DEVICES } from './radioddity/devices.ts'
import { YAESU, YAESU_DEVICES } from './yaesu/devices.ts'

export interface Brand {
  /** Also its page's address, `/yaesu` (yaesu.html), and its folder in src/. */
  id: string
  name: string
}

/**
 * A radio is `ready` when its image can be loaded and edited, `beta` when it can but is not stable
 * yet, `planned` while its format is still being worked out (it is listed but cannot be opened).
 */
export type DeviceStatus = 'ready' | 'beta' | 'planned'

/** Its description is in the brand's texts (<brand>/locales), under its id. */
export interface Device {
  /** Also its page's address under its brand, `/yaesu/ft70d` (yaesu/ft70d.html), and its folder. */
  id: string
  brand: Brand
  /** Model name, as on the radio. */
  name: string
  /** The drawing that stands for it. */
  shape: 'mobile' | 'handheld'
  status: DeviceStatus
}

export const BRANDS: readonly Brand[] = [YAESU, RADIODDITY, ANYTONE]

export const DEVICES: readonly Device[] = [...YAESU_DEVICES, ...RADIODDITY_DEVICES, ...ANYTONE_DEVICES]

/** The radios that have a page. */
export const OPEN_DEVICES: readonly Device[] = DEVICES.filter((d) => d.status !== 'planned')

export const deviceById = (id: unknown): Device | undefined => DEVICES.find((d) => d.id === id)

// Addresses of the pages, from the site's root. They have no extension; the server finds the
// .html file (doc/deploy.md). Pages link to each other relatively, so the site can be in a folder.
export const brandPath = (brand: Brand): string => brand.id
export const devicePath = (device: Device): string => `${device.brand.id}/${device.id}`
