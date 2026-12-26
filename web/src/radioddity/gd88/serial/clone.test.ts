import { describe, expect, it } from 'vitest'
import { LinkError, type Link } from '../../../serial/link'
import { PAGE_SIZE } from '../codec/image'
import { CHECKSUM_LABEL, PAGE_REQUEST, READ_REQUEST, receiveImage } from './clone'

const PAGES = 57
/** Made up: every page differs, and the sum does not fit 16 bits. */
const memory = Uint8Array.from({ length: PAGES * PAGE_SIZE }, (_, i) => (i * 7 + (i >> 11)) & 0xff)

interface Faults {
  model?: string
  pages?: [number, number]
  /** Stops answering after this many pages. */
  stopAfter?: number
  sumError?: number
  closed?: boolean
}

/** A radio that answers only what it is asked, as the GD-88 does. */
const simulatedRadio = ({ model = 'EOPSAB.000', pages = [55, 2], stopAfter = Infinity, sumError = 0, closed = false }: Faults = {}) => {
  let output: number[] = []
  let sent = -1
  const requests: number[][] = []
  const link: Link = {
    write: (bytes) => {
      requests.push([...bytes])
      const request = String.fromCharCode(...bytes)
      if (request.startsWith('Flash Read ')) {
        const answer = new Uint8Array(106)
        answer.set(new TextEncoder().encode(model), 31)
        answer[18] = pages[0]
        answer[20] = pages[1]
        output.push(...answer)
        sent = 0
      } else if (request === 'Read' && sent >= 0 && sent < stopAfter) {
        if (sent < PAGES) {
          output.push(...memory.subarray(sent * PAGE_SIZE, (sent + 1) * PAGE_SIZE))
        } else {
          const sum = new Uint8Array(4)
          new DataView(sum.buffer).setUint32(0, memory.reduce((a, b) => a + b, 0) + sumError)
          output.push(...new TextEncoder().encode(CHECKSUM_LABEL), ...sum)
        }
        sent++
      }
      return Promise.resolve()
    },
    read: (count) => {
      if (closed || output.length < count) {
        return Promise.reject(new LinkError(closed ? 'closed' : 'timeout'))
      }
      const out = Uint8Array.from(output.slice(0, count))
      output = output.slice(count)
      return Promise.resolve(out)
    },
  }
  return { link, requests }
}

const errorOf = async (link: Link) => {
  const r = await receiveImage(link, () => undefined)
  return r.ok ? null : r.error
}

describe('receiveImage', () => {
  it('asks for the memory, then for each page and the checksum', async () => {
    const { link, requests } = simulatedRadio()
    const progress: number[][] = []
    const r = await receiveImage(link, (...step) => progress.push(step))
    expect(r.ok && r.value).toEqual(memory)
    expect(requests).toEqual([[...READ_REQUEST], ...Array.from({ length: PAGES + 1 }, () => [...PAGE_REQUEST])])
    expect(READ_REQUEST).toHaveLength(31)
    expect(progress).toHaveLength(PAGES + 1)
    expect(progress.at(-1)).toEqual([memory.length, memory.length])
  })

  it('adds the two page counts of the answer', async () => {
    const r = await receiveImage(simulatedRadio({ pages: [PAGES, 0] }).link, () => undefined)
    expect(r.ok && r.value).toEqual(memory)
  })

  it('refuses another radio before asking for its memory', async () => {
    for (const faults of [{ model: '+DRS-300UV+' }, { pages: [0, 0] as [number, number] }]) {
      const { link, requests } = simulatedRadio(faults)
      expect(await errorOf(link)).toMatchObject({ key: 'radioddity/gd88:error.notRadio' })
      expect(requests).toHaveLength(1)
    }
  })

  it('reports a damaged transfer, a radio that stops, and a closed port', async () => {
    expect(await errorOf(simulatedRadio({ sumError: 1 }).link)).toMatchObject({ key: 'radioddity/gd88:error.checksum' })
    expect(await errorOf(simulatedRadio({ stopAfter: 3 }).link)).toEqual({
      key: 'radioddity/gd88:error.stopped',
      values: { received: 3 * PAGE_SIZE, total: memory.length },
    })
    expect(await errorOf(simulatedRadio({ stopAfter: PAGES }).link)).toMatchObject({ key: 'radioddity/gd88:error.stopped' })
    expect(await errorOf(simulatedRadio({ closed: true }).link)).toMatchObject({ key: 'error.closed' })
    const silent: Link = { write: () => Promise.resolve(), read: () => Promise.reject(new LinkError('timeout')) }
    expect(await errorOf(silent)).toMatchObject({ key: 'radioddity/gd88:error.noAnswer' })
  })
})
