// The Yaesu radios the application knows.

import type { Brand, Device } from '../devices.ts'

export const YAESU: Brand = { id: 'yaesu', name: 'Yaesu' }

export const FTM100D: Device = {
  id: 'ftm100d',
  brand: YAESU,
  name: 'FTM-100D',
  shape: 'mobile',
  status: 'ready',
}

export const FT70D: Device = {
  id: 'ft70d',
  brand: YAESU,
  name: 'FT-70D',
  shape: 'handheld',
  status: 'ready',
}

export const YAESU_DEVICES: readonly Device[] = [FTM100D, FT70D]
