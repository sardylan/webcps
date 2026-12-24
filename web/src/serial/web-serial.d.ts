// The part of the Web Serial API (https://wicg.github.io/serial/) this application uses: it is
// not in TypeScript's DOM library. Chromium-based desktop browsers offer it to secure pages.

interface SerialPortInfo {
  usbVendorId?: number
  usbProductId?: number
}

interface SerialOptions {
  baudRate: number
  dataBits?: 7 | 8
  stopBits?: 1 | 2
  parity?: 'none' | 'even' | 'odd'
  bufferSize?: number
  flowControl?: 'none' | 'hardware'
}

interface SerialOutputSignals {
  dataTerminalReady?: boolean
  requestToSend?: boolean
  break?: boolean
}

interface SerialPort extends EventTarget {
  readonly readable: ReadableStream<Uint8Array> | null
  readonly writable: WritableStream<Uint8Array> | null
  getInfo(): SerialPortInfo
  open(options: SerialOptions): Promise<void>
  close(): Promise<void>
  setSignals(signals: SerialOutputSignals): Promise<void>
}

interface SerialPortFilter {
  usbVendorId?: number
  usbProductId?: number
}

interface Serial extends EventTarget {
  getPorts(): Promise<SerialPort[]>
  requestPort(options?: { filters?: SerialPortFilter[] }): Promise<SerialPort>
}

interface Navigator {
  /** Missing where the browser has no Web Serial, or the page is not secure (HTTPS). */
  readonly serial?: Serial
}
