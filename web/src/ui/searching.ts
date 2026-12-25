// The search of the home page: by brand or model.

import { BRANDS, DEVICES, type Brand, type Device } from '../devices'

export const deviceLabel = (device: Device): string => `${device.brand.name} ${device.name}`

/** Case, spaces and hyphens do not count: "ft70d" finds the FT-70D. */
const normalize = (text: string): string => text.toLowerCase().replace(/[\s-]/g, '')

const matches = (text: string, query: string): boolean => normalize(text).includes(normalize(query))

/** The radios whose brand and model contain the query; all of them when it is empty. */
export const searchDevices = (query: string, devices: readonly Device[] = DEVICES): Device[] =>
  devices.filter((d) => matches(deviceLabel(d), query))

/** What to suggest while typing: first the brands, then the radios. */
export const suggestions = (
  query: string,
  brands: readonly Brand[] = BRANDS,
  devices: readonly Device[] = DEVICES,
): string[] =>
  normalize(query) === ''
    ? []
    : [...brands.map((b) => b.name).filter((name) => matches(name, query)), ...searchDevices(query, devices).map(deviceLabel)]
