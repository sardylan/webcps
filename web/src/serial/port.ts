// Opens a serial port (Web Serial) for a cable transfer and turns it into a Link. Shared by the
// protocols of every radio; each protocol is in its radio's folder.

import { fail, type Result } from '../codec/result'
import { LinkError, type Link } from './link'

export interface TransferOptions {
  /** Called as bytes arrive or are acknowledged. */
  onProgress: (done: number, total: number) => void
  /** Aborted when the user cancels: the port is then closed and the promise settles. */
  signal: AbortSignal
}

const concat = (a: Uint8Array, b: Uint8Array): Uint8Array => {
  const out = new Uint8Array(a.length + b.length)
  out.set(a)
  out.set(b, a.length)
  return out
}

/** A Link over an open port: buffers what arrives, and waits at most the given time per read. */
const portLink = (
  read: () => Promise<ReadableStreamReadResult<Uint8Array>>,
  writer: WritableStreamDefaultWriter<Uint8Array>,
): Link => {
  let buffered: Uint8Array = new Uint8Array(0)
  // A read still running when a wait timed out is kept for the next wait, so no data is lost.
  let pending: Promise<ReadableStreamReadResult<Uint8Array>> | null = null

  return {
    read: async (count, timeoutMs) => {
      const deadline = Date.now() + timeoutMs
      while (buffered.length < count) {
        pending ??= read()
        let timer: ReturnType<typeof setTimeout> | undefined
        const timeout = new Promise<'timeout'>((resolve) => {
          timer = setTimeout(() => resolve('timeout'), Math.max(0, deadline - Date.now()))
        })
        const result = await Promise.race([pending, timeout])
        clearTimeout(timer)
        if (result === 'timeout') {
          throw new LinkError('timeout')
        }
        pending = null
        if (result.done) {
          throw new LinkError('closed')
        }
        buffered = concat(buffered, result.value)
      }
      const out = buffered.slice(0, count)
      buffered = buffered.slice(count)
      return out
    },
    write: (bytes) => writer.write(bytes),
  }
}

/**
 * The browser's own default, 255 bytes, is too small for a radio with its own USB port: the FT-70D
 * sends 16 KB at once. Chrome on macOS loses bytes even so: the system stores each 0xFF twice in
 * the mode Chrome uses, and drops what does not fit its own queue.
 */
const BUFFER_SIZE = 262_144

/** How long closing waits for the bytes still queued to leave the port. */
const DRAIN_TIMEOUT_MS = 5_000

/**
 * Opens the chosen port (8N1, no flow control), runs a transfer on it, and always closes it.
 * DTR and RTS are off, unless `lines` is true: a
 * radio with its own USB port may wait for them. Before closing, the bytes still queued are
 * sent (closing at once would drop the end of a write). Aborting the signal closes the port
 * at once; the transfer then ends as "closed".
 */
export const withPort = async <T>(
  port: SerialPort,
  baudRate: number,
  signal: AbortSignal,
  transfer: (link: Link) => Promise<Result<T>>,
  lines = false,
): Promise<Result<T>> => {
  try {
    await port.open({ baudRate, dataBits: 8, stopBits: 1, parity: 'none', flowControl: 'none', bufferSize: BUFFER_SIZE })
  } catch (e) {
    return fail(`The serial port cannot be opened (is another program using it?): ${e instanceof Error ? e.message : String(e)}`)
  }
  const first = port.readable?.getReader()
  const writer = port.writable?.getWriter()
  if (!first || !writer) {
    first?.releaseLock()
    writer?.releaseLock()
    await port.close().catch(() => undefined)
    return fail('The serial port opened but cannot be read or written.')
  }
  let reader = first
  // A break does not close the port: Web Serial ends the stream with an error and offers a new one.
  // The checksums of the protocols find any data lost with it.
  const read = async (): Promise<ReadableStreamReadResult<Uint8Array>> => {
    for (;;) {
      try {
        return await reader.read()
      } catch (e) {
        const next = e instanceof DOMException && e.name === 'BreakError' ? port.readable : null
        if (!next) {
          throw e
        }
        reader.releaseLock()
        reader = next.getReader()
      }
    }
  }
  const stop = () => void reader.cancel().catch(() => undefined)
  signal.addEventListener('abort', stop)
  try {
    await port.setSignals({ dataTerminalReady: lines, requestToSend: lines }).catch(() => undefined)
    return await transfer(portLink(read, writer))
  } finally {
    signal.removeEventListener('abort', stop)
    if (!signal.aborted) {
      // Closing the writer resolves once everything written has left the port.
      let timer: ReturnType<typeof setTimeout> | undefined
      await Promise.race([
        writer.close().catch(() => undefined),
        new Promise((resolve) => {
          timer = setTimeout(resolve, DRAIN_TIMEOUT_MS)
        }),
      ])
      clearTimeout(timer)
    }
    await reader.cancel().catch(() => undefined)
    reader.releaseLock()
    writer.releaseLock()
    await port.close().catch(() => undefined)
  }
}
