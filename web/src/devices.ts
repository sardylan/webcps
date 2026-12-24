// The radios the application knows, shown on the home page.
// A radio is `ready` when its image can be loaded and edited, `planned` while its format is
// still being worked out (it is listed but cannot be opened).

export type DeviceId = 'ftm100d' | 'ft70d'

export type BrandId = 'yaesu'

export interface Brand {
  /** Also its page's address: `/yaesu` (yaesu.html). */
  id: BrandId
  name: string
}

export const BRANDS: readonly Brand[] = [{ id: 'yaesu', name: 'Yaesu' }]

export const brandById = (id: unknown): Brand | undefined => BRANDS.find((b) => b.id === id)

export type DeviceStatus = 'ready' | 'planned'

export interface Device {
  /** Also its page's address under its brand: `/yaesu/ft70d` (yaesu/ft70d.html). */
  id: DeviceId
  brand: Brand
  /** Model name, as on the radio. */
  name: string
  /** What kind of radio it is, in a few words. */
  kind: string
  status: DeviceStatus
  /** What the editor reads and writes, or why it cannot be opened yet. */
  summary: string
}

const [YAESU] = BRANDS as readonly [Brand]

export const DEVICES: readonly Device[] = [
  {
    id: 'ftm100d',
    brand: YAESU,
    name: 'FTM-100D',
    kind: 'Mobile, dual band, C4FM',
    status: 'ready',
    summary: 'Memory channels of both sides and the radio settings, from an SD-card backup or through the PC cable.',
  },
  {
    id: 'ft70d',
    brand: YAESU,
    name: 'FT-70D',
    kind: 'Handheld, dual band, C4FM',
    status: 'ready',
    summary: 'Memories, PMS, skip-search and home channels and the main settings, through a USB cable or from an image file (.img, .ft70d).',
  },
]

export const deviceById = (id: unknown): Device | undefined => DEVICES.find((d) => d.id === id)

// Addresses of the pages, from the site's root. They have no extension; the server finds the
// .html file (doc/deploy.md). Pages link to each other relatively, so the site can be in a folder.
export const brandPath = (brand: Brand): string => brand.id
export const devicePath = (device: Device): string => `${device.brand.id}/${device.id}`
