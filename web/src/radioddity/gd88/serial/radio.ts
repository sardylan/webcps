// Reading the GD-88's memory, and reading and writing its list of radio IDs, through a serial port (Web Serial). The protocol itself is in clone.ts;
// port.ts opens the port.

import type { Result } from '../../../codec/result'
import { withPort, type TransferOptions } from '../../../serial/port'
import { BAUD_RATE, receiveImage } from './clone'
import { receiveRadioIds, sendRadioIds } from './radioIds'

/** The other programs that read this radio open the port with DTR and RTS on. */
const LINES = true

/** Reads the whole memory of the radio from the chosen port (not open yet). */
export const readRadio = (port: SerialPort, { onProgress, signal }: TransferOptions): Promise<Result<Uint8Array>> =>
  withPort(port, BAUD_RATE, signal, (link) => receiveImage(link, onProgress), LINES)

export const readRadioIds = (port: SerialPort, { onProgress, signal }: TransferOptions): Promise<Result<Uint8Array>> =>
  withPort(port, BAUD_RATE, signal, (link) => receiveRadioIds(link, onProgress), LINES)

export const writeRadioIds = (port: SerialPort, entries: Uint8Array, count: number, { onProgress, signal }: TransferOptions): Promise<Result<void>> =>
  withPort(port, BAUD_RATE, signal, (link) => sendRadioIds(link, entries, count, onProgress), LINES)
