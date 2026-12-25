// Whether this browser can read from the radio through a serial port (Web Serial).

export type SerialSupport = { available: true } | { available: false; reason: string }

/** Decides from what the browser offers; kept apart from `window` so it can be tested. */
export const serialSupport = (env: { secure: boolean; hasSerial: boolean }): SerialSupport =>
  !env.secure
    ? { available: false, reason: 'Reading from the radio needs the page to be opened over HTTPS.' }
    : !env.hasSerial
      ? {
          available: false,
          reason: 'This browser does not support WebSerial: reading from the radio needs Chrome, Edge, Opera or Firefox on a computer.',
        }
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
export const portLabel = (info: SerialPortInfo): string =>
  info.usbVendorId === undefined
    ? 'serial port'
    : `USB serial port ${hex4(info.usbVendorId)}:${hex4(info.usbProductId ?? 0)}`
