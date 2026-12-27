// Reading and writing the AT-D878UVII Plus through a serial port (Web Serial). The protocol itself is in clone.ts
// and write.ts; port.ts opens the port.

import type { Result } from '../../../codec/result'
import { withPort, type TransferOptions } from '../../../serial/port'
import type { D878Image } from '../codec/image'
import type { PictureId } from '../codec/pictures'
import { BAUD_RATE, receiveImage } from './clone'
import { receivePicture } from './pictures'
import { receiveRadioIds } from './radioIds'
import { sendImage } from './write'

/** Reads the radio's memory from the chosen port (not open yet). */
export const readRadio = (port: SerialPort, { onProgress, signal }: TransferOptions): Promise<Result<Uint8Array>> =>
  withPort(port, BAUD_RATE, signal, (link) => receiveImage(link, onProgress), true)

/** Writes to the radio what differs in the image. */
export const writeRadio = (port: SerialPort, image: D878Image, { onProgress, signal }: TransferOptions): Promise<Result<void>> =>
  withPort(port, BAUD_RATE, signal, (link) => sendImage(link, image, onProgress), true)

export const readRadioIds = (port: SerialPort, { onProgress, signal }: TransferOptions): Promise<Result<Uint8Array>> =>
  withPort(port, BAUD_RATE, signal, (link) => receiveRadioIds(link, onProgress), true)

export const readPicture = (port: SerialPort, id: PictureId, { onProgress, signal }: TransferOptions): Promise<Result<Uint8Array>> =>
  withPort(port, BAUD_RATE, signal, (link) => receivePicture(link, id, onProgress), true)
