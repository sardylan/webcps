import { describe, expect, it } from 'vitest'
import { portLabel, serialSupport } from './support'

describe('serialSupport', () => {
  it('needs a secure page first, then Web Serial', () => {
    expect(serialSupport({ secure: true, hasSerial: true })).toEqual({ available: true })
    expect(serialSupport({ secure: false, hasSerial: false })).toMatchObject({ available: false, reason: expect.stringContaining('HTTPS') })
    expect(serialSupport({ secure: true, hasSerial: false })).toMatchObject({ available: false, reason: expect.stringContaining('does not support WebSerial') })
  })
})

describe('portLabel', () => {
  it('shows the USB ids when the port has them', () => {
    expect(portLabel({ usbVendorId: 0x67b, usbProductId: 0x2303 })).toBe('USB serial port 067b:2303')
    expect(portLabel({})).toBe('serial port')
  })
})
