// Reading the GD-88's memory through a serial port (Web Serial). The protocol itself is in clone.ts;
// port.ts opens the port.

import type { Result } from '../../../codec/result'
import { withPort, type TransferOptions } from '../../../serial/port'
import { BAUD_RATE, receiveImage } from './clone'

/** The other programs that read this radio open the port with DTR and RTS on. */
const LINES = true

/** Reads the whole memory of the radio from the chosen port (not open yet). */
export const readRadio = (port: SerialPort, { onProgress, signal }: TransferOptions): Promise<Result<Uint8Array>> =>
  withPort(port, BAUD_RATE, signal, (link) => receiveImage(link, onProgress), LINES)
