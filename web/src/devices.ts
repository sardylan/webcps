// The brands and radios the application knows, shown on the home page. Each brand lists its own in
// <brand>/devices.ts.

import { YAESU, YAESU_DEVICES } from './yaesu/devices.ts'

export interface Brand {
  /** Also its page's address, `/yaesu` (yaesu.html), and its folder in src/. */
  id: string
  name: string
}

/**
 * A radio is `ready` when its image can be loaded and edited, `planned` while its format is
 * still being worked out (it is listed but cannot be opened).
 */
export type DeviceStatus = 'ready' | 'planned'

export interface Device {
  /** Also its page's address under its brand, `/yaesu/ft70d` (yaesu/ft70d.html), and its folder. */
  id: string
  brand: Brand
  /** Model name, as on the radio. */
  name: string
  /** What kind of radio it is, in a few words. */
  kind: string
  /** The drawing that stands for it. */
  shape: 'mobile' | 'handheld'
  status: DeviceStatus
  /** What the editor reads and writes, or why it cannot be opened yet. */
  summary: string
}

export const BRANDS: readonly Brand[] = [YAESU]

export const DEVICES: readonly Device[] = [...YAESU_DEVICES]

export const deviceById = (id: unknown): Device | undefined => DEVICES.find((d) => d.id === id)

// Addresses of the pages, from the site's root. They have no extension; the server finds the
// .html file (doc/deploy.md). Pages link to each other relatively, so the site can be in a folder.
export const brandPath = (brand: Brand): string => brand.id
export const devicePath = (device: Device): string => `${device.brand.id}/${device.id}`
