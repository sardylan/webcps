// Reading and writing the FT-70D's memory through a serial port (Web Serial). The protocol
// itself is in clone.ts; port.ts opens the port.

import type { Ft70Image } from '../codec/image'
import { fail, type Result } from '../../../codec/result'
import { withPort, type TransferOptions } from '../../../serial/port'
import { BAUD_RATE, receiveImage, sendImage } from './clone'

/**
 * The FT-70D's own USB port (a CDC serial device) is used with DTR and RTS on: with them off
 * the radio did not start sending to a script (checked on a radio).
 */
const LINES = true

/** Reads the identification frame and the memory buffer of the radio from the chosen port. */
export const readRadio = (port: SerialPort, { onProgress, signal }: TransferOptions): Promise<Result<Uint8Array>> =>
  withPort(port, BAUD_RATE, signal, (link) => receiveImage(link, onProgress), LINES)

/** Writes an image to the radio, which must already be waiting to receive. */
export const writeRadio = (port: SerialPort, image: Ft70Image, { onProgress, signal }: TransferOptions): Promise<Result<void>> =>
  image.id === null
    ? Promise.resolve(fail('This image does not hold the identification of the radio: read the radio first.'))
    : withPort(port, BAUD_RATE, signal, (link) => sendImage(link, image.id as Uint8Array, image.bytes, onProgress), LINES)
