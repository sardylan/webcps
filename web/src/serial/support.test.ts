import { describe, expect, it } from 'vitest'
import { losesUsbData, portLabel, serialSupport } from './support'

describe('serialSupport', () => {
  it('needs a secure page first, then Web Serial', () => {
    expect(serialSupport({ secure: true, hasSerial: true })).toEqual({ available: true })
    expect(serialSupport({ secure: false, hasSerial: false })).toMatchObject({ available: false, reason: 'serial.needsHttps' })
    expect(serialSupport({ secure: true, hasSerial: false })).toMatchObject({ available: false, reason: 'serial.unsupported', hint: 'serial.unsupportedHint' })
  })
})

describe('losesUsbData', () => {
  it('is true only for Chrome and its relatives on a Mac', () => {
    const mac = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko)'
    expect(losesUsbData(`${mac} Chrome/159.0.0.0 Safari/537.36`)).toBe(true)
    expect(losesUsbData(`${mac} Chrome/159.0.0.0 Safari/537.36 Edg/159.0.0.0`)).toBe(true)
    expect(losesUsbData('Mozilla/5.0 (Macintosh; Intel Mac OS X 10.15; rv:161.0) Gecko/20100101 Firefox/161.0')).toBe(false)
    expect(losesUsbData('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.0.0 Safari/537.36')).toBe(false)
  })
})

describe('portLabel', () => {
  it('shows the USB ids when the port has them', () => {
    expect(portLabel({ usbVendorId: 0x67b, usbProductId: 0x2303 })).toEqual({ key: 'cable.usbPort', values: { id: '067b:2303' } })
    expect(portLabel({})).toEqual({ key: 'cable.serialPort' })
  })
})
