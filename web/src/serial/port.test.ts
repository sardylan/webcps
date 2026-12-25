import { describe, expect, it } from 'vitest'
import { ok } from '../codec/result'
import { withPort } from './port'

/** A port whose stream ends with each error in turn, then continues on a new one, as Web Serial does. */
const fakePort = (parts: (Uint8Array | string)[]): SerialPort => {
  let current: ReadableStream<Uint8Array> | null = null
  const next = () =>
    new ReadableStream<Uint8Array>(
      {
        pull: (c) => {
          const part = parts.shift()
          if (part instanceof Uint8Array) {
            c.enqueue(part)
          } else if (part) {
            current = null
            c.error(new DOMException(part, part))
          }
        },
      },
      { highWaterMark: 0 },
    )
  const port = {
    get readable() {
      return (current ??= next())
    },
    writable: new WritableStream<Uint8Array>(),
    getInfo: () => ({}),
    open: () => Promise.resolve(),
    close: () => Promise.resolve(),
    setSignals: () => Promise.resolve(),
  }
  return port as unknown as SerialPort
}

const readFour = (parts: (Uint8Array | string)[]) =>
  withPort(fakePort(parts), 38_400, new AbortController().signal, async (link) => ok([...(await link.read(4, 1_000))]))

describe('withPort', () => {
  it('goes on after a break, before or among the data', async () => {
    const r = await readFour(['BreakError', Uint8Array.of(1, 2), 'BreakError', Uint8Array.of(3, 4)])
    expect(r).toEqual(ok([1, 2, 3, 4]))
  })

  it('stops on any other error', async () => {
    await expect(readFour([Uint8Array.of(1, 2), 'NetworkError', Uint8Array.of(3, 4)])).rejects.toThrow('NetworkError')
  })
})
