// Reading and writing the FTM-100D's memory through a serial port (Web Serial). The protocol
// itself is in clone.ts; port.ts opens the port.

import type { Result } from '../../../codec/result'
import { withPort, type TransferOptions } from '../../../serial/port'
import { BAUD_RATE, receiveImage, sendImage, TRANSFER_SIZE } from './clone'

/**
 * Name given to an image read from the radio. Not the name of an SD-card backup: the image lacks
 * the radio's adjustment block (clone.ts), so it must never be restored from the card; it goes
 * back to the radio over the cable, which does not carry that block.
 */
export const RADIO_FILE_NAME = 'FTM100D-radio.dat'

/** Bytes of a whole transfer, either way, for the progress bar. */
export const RADIO_TRANSFER_SIZE = TRANSFER_SIZE

/** Reads the whole memory of the radio from the chosen port (not open yet). */
export const readRadio = (port: SerialPort, { onProgress, signal }: TransferOptions): Promise<Result<Uint8Array>> =>
  withPort(port, BAUD_RATE, signal, (link) => receiveImage(link, onProgress))

/**
 * Writes a full image to the radio, which must already be waiting (CLONE, "Other → This radio").
 * The radio keeps its own adjustment block and header (clone.ts).
 */
export const writeRadio = (
  port: SerialPort,
  image: Uint8Array,
  { onProgress, signal }: TransferOptions,
): Promise<Result<void>> => withPort(port, BAUD_RATE, signal, (link) => sendImage(link, image, onProgress))
