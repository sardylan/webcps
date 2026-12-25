// The Yaesu radios the application knows.

import type { Brand, Device } from '../devices.ts'

export const YAESU: Brand = { id: 'yaesu', name: 'Yaesu' }

export const FTM100D: Device = {
  id: 'ftm100d',
  brand: YAESU,
  name: 'FTM-100D',
  kind: 'Mobile, dual band, C4FM',
  shape: 'mobile',
  status: 'ready',
  summary: 'Memory channels of both sides and the radio settings, from an SD-card backup or through the PC cable.',
}

export const FT70D: Device = {
  id: 'ft70d',
  brand: YAESU,
  name: 'FT-70D',
  kind: 'Handheld, dual band, C4FM',
  shape: 'handheld',
  status: 'ready',
  summary: 'Memories, PMS, skip-search and home channels and the main settings, through a USB cable or from an image file (.img, .ft70d).',
}

export const YAESU_DEVICES: readonly Device[] = [FTM100D, FT70D]
