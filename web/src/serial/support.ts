// Whether this browser can read from the radio through a serial port (Web Serial).

import { message, type Message } from '../codec/result'

/** `reason` is the key of the text that says why, `hint` of the one that says what to do about it. */
export type SerialSupport =
  | { available: true }
  | { available: false; reason: 'serial.needsHttps' | 'serial.unsupported'; hint?: 'serial.unsupportedHint' }

/** Decides from what the browser offers; kept apart from `window` so it can be tested. */
export const serialSupport = (env: { secure: boolean; hasSerial: boolean }): SerialSupport =>
  !env.secure
    ? { available: false, reason: 'serial.needsHttps' }
    : !env.hasSerial
      ? { available: false, reason: 'serial.unsupported', hint: 'serial.unsupportedHint' }
      : { available: true }

export const browserSerialSupport = (): SerialSupport =>
  serialSupport({ secure: window.isSecureContext, hasSerial: navigator.serial !== undefined })

/**
 * Chrome and the browsers made from it lose data on macOS when a radio with its own USB port sends
 * its memory (see port.ts). Firefox does not.
 */
export const losesUsbData = (userAgent: string): boolean => userAgent.includes('Macintosh') && userAgent.includes('Chrome/')

const hex4 = (n: number): string => n.toString(16).padStart(4, '0')

/** How a port chosen by the user is shown: its USB vendor and product id when it has them. */
export const portLabel = (info: SerialPortInfo): Message =>
  info.usbVendorId === undefined
    ? message('cable.serialPort')
    : message('cable.usbPort', { id: `${hex4(info.usbVendorId)}:${hex4(info.usbProductId ?? 0)}` })
