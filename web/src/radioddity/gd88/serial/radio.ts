// Reading and writing the GD-88's memory, its list of radio IDs and its startup image, through a serial
// port (Web Serial). The protocol itself is in clone.ts and areas.ts; port.ts opens the port.

import type { ListKind, RadioId } from '../../../codec/radioIds'
import type { Result } from '../../../codec/result'
import { withPort, type TransferOptions } from '../../../serial/port'
import { encodeRadioIds } from '../codec/radioIds'
import { BAUD_RATE, receiveImage } from './clone'
import { sendImage } from './image'
import { receiveRadioIds, sendRadioIds } from './radioIds'
import { receiveStartupImage, sendStartupImage } from './startupImage'

/** The other programs that read this radio open the port with DTR and RTS on. */
const LINES = true

/** Reads the whole memory of the radio from the chosen port (not open yet). */
export const readRadio = (port: SerialPort, { onProgress, signal }: TransferOptions): Promise<Result<Uint8Array>> =>
  withPort(port, BAUD_RATE, signal, (link) => receiveImage(link, onProgress), LINES)

/** Writes an image in place of the radio's whole memory. */
export const writeRadio = (port: SerialPort, bytes: Uint8Array, { onProgress, signal }: TransferOptions): Promise<Result<void>> =>
  withPort(port, BAUD_RATE, signal, (link) => sendImage(link, bytes, onProgress), LINES)

export const readRadioIds = (port: SerialPort, { onProgress, signal }: TransferOptions): Promise<Result<Uint8Array>> =>
  withPort(port, BAUD_RATE, signal, (link) => receiveRadioIds(link, onProgress), LINES)

export const writeRadioIds = (port: SerialPort, list: readonly RadioId[], kind: ListKind, { onProgress, signal }: TransferOptions): Promise<Result<void>> =>
  withPort(port, BAUD_RATE, signal, (link) => sendRadioIds(link, encodeRadioIds(list, kind), list.length, kind, onProgress), LINES)

export const readStartupImage = (port: SerialPort, { onProgress, signal }: TransferOptions): Promise<Result<Uint8Array>> =>
  withPort(port, BAUD_RATE, signal, (link) => receiveStartupImage(link, onProgress), LINES)

export const writeStartupImage = (port: SerialPort, bytes: Uint8Array, { onProgress, signal }: TransferOptions): Promise<Result<void>> =>
  withPort(port, BAUD_RATE, signal, (link) => sendStartupImage(link, bytes, onProgress), LINES)
