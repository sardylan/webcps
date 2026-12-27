// The AnyTone radios the application knows.

import type { Brand, Device } from '../devices.ts'

export const ANYTONE: Brand = { id: 'anytone', name: 'AnyTone' }

export const D878UVII: Device = {
  id: 'd878uvii',
  brand: ANYTONE,
  name: 'AT-D878UVII Plus',
  shape: 'handheld',
  status: 'beta',
}

export const ANYTONE_DEVICES: readonly Device[] = [D878UVII]
