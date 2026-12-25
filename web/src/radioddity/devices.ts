// The Radioddity radios the application knows.

import type { Brand, Device } from '../devices.ts'

export const RADIODDITY: Brand = { id: 'radioddity', name: 'Radioddity' }

export const GD88: Device = {
  id: 'gd88',
  brand: RADIODDITY,
  name: 'GD-88',
  shape: 'handheld',
  status: 'ready',
}

export const RADIODDITY_DEVICES: readonly Device[] = [GD88]
