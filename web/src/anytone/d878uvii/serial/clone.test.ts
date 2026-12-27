import { describe, expect, it } from 'vitest'
import { LinkError, type Link } from '../../../serial/link'
import { loadImage, offsetOf } from '../codec/image'
import { PICTURE_LENGTH, PICTURES } from '../codec/pictures'
import { IDENTITY, sampleBytes } from '../codec/sample.test-helper'
import { BLOCK_LENGTH, readRequest, receiveImage } from './clone'
import { receivePicture } from './pictures'

const memory = sampleBytes()

interface Faults {
  identity?: Uint8Array
  /** The numbers of the answers to spoil, from 0. */
  damaged?: (answer: number) => boolean
  stopAfter?: number
  closed?: boolean
  silent?: boolean
  /** The memory it holds, when it is not the sample. */
  answer?: (address: number, length: number) => Uint8Array
}

const fromSample = (address: number, length: number): Uint8Array => memory.subarray(offsetOf(address, length), offsetOf(address, length) + length)

/** A radio that answers only reads, and only in a session, as the real one does. */
const simulatedRadio = ({ identity = IDENTITY, damaged = () => false, stopAfter = Infinity, closed = false, silent = false, answer = fromSample }: Faults = {}) => {
  let output: number[] = []
  let session = false
  let answers = 0
  const requests: string[] = []
  const link: Link = {
    write: (bytes) => {
      const request = String.fromCharCode(...bytes)
      requests.push(request)
      if (silent) {
        return Promise.resolve()
      }
      if (request === 'PROGRAM') {
        session = true
        output.push(0x51, 0x58, 0x06)
      } else if (session && request === '\x02') {
        output.push(...identity)
      } else if (session && request === 'END') {
        session = false
        output.push(0x06)
      } else if (session && bytes[0] === 0x52 && bytes.length === 6 && answers < stopAfter) {
        const address = new DataView(bytes.buffer, bytes.byteOffset).getUint32(1)
        const length = bytes[5] ?? 0
        const body = [...bytes.subarray(1), ...answer(address, length)]
        const sum = body.reduce((a, b) => a + b, 0) + (damaged(answers) ? 1 : 0)
        output.push(0x57, ...body, sum & 0xff, 0x06)
        answers++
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
  it('asks only for what is in use, in a session that it closes, and never for anything else', async () => {
    const { link, requests } = simulatedRadio()
    const progress: number[][] = []
    const r = await receiveImage(link, (...step) => progress.push(step))
    expect(r.ok && Buffer.compare(r.value, memory)).toBe(0)
    expect(r.ok && loadImage('radio.bin', r.value).ok).toBe(true)
    const [received = 0, total] = progress.at(-1) ?? []
    expect(received).toBe(total)
    expect(received).toBeLessThan(50_000)
    // The memory is asked in whole blocks of 16 bytes.
    expect(requests.slice(2, -1).every((request) => request.charCodeAt(4) % 16 === 0 && request.charCodeAt(5) % 16 === 0)).toBe(true)
    expect(requests.slice(0, 2)).toEqual(['PROGRAM', '\x02'])
    expect(requests.at(-1)).toBe('END')
    expect(requests.slice(2, -1).every((request) => request.startsWith('R') && request.length === 6)).toBe(true)
    expect([...readRequest(0x800000, BLOCK_LENGTH)]).toEqual([0x52, 0, 0x80, 0, 0, 240])
  })

  it('asks again for a damaged block, and gives up when it stays so', async () => {
    const once = simulatedRadio({ damaged: (answer) => answer === 2 })
    const r = await receiveImage(once.link, () => undefined)
    expect(r.ok && Buffer.compare(r.value, memory)).toBe(0)
    const always = simulatedRadio({ damaged: () => true })
    expect(await errorOf(always.link)).toMatchObject({ key: 'anytone/d878uvii:error.checksum' })
    expect(always.requests.at(-1)).toBe('END')
  })

  it('refuses another radio, reading nothing from it', async () => {
    const { link, requests } = simulatedRadio({ identity: Uint8Array.of(...IDENTITY.slice(0, 7), 0, ...IDENTITY.slice(8)) })
    expect(await errorOf(link)).toMatchObject({ key: 'anytone/d878uvii:error.notRadio' })
    expect(requests).toEqual(['PROGRAM', '\x02', 'END'])
  })

  it('reports a radio that stops or does not answer, and a closed port', async () => {
    const stopped = simulatedRadio({ stopAfter: 3 })
    expect(await errorOf(stopped.link)).toMatchObject({
      key: 'anytone/d878uvii:error.stopped',
      // The first area is of 560 bytes.
      values: { received: 560 },
    })
    expect(stopped.requests.at(-1)).toBe('END')
    expect(await errorOf(simulatedRadio({ silent: true }).link)).toMatchObject({ key: 'anytone/d878uvii:error.noAnswer' })
    expect(await errorOf(simulatedRadio({ closed: true }).link)).toMatchObject({ key: 'error.closed' })
  })
})

describe('receivePicture', () => {
  it('asks only for the picture', async () => {
    const memory = Uint8Array.from({ length: PICTURE_LENGTH }, (_, i) => (i * 7) & 0xff)
    const { link, requests } = simulatedRadio({ answer: (address, length) => memory.subarray(address - PICTURES.background1, address - PICTURES.background1 + length) })
    const r = await receivePicture(link, 'background1', () => undefined)
    expect(r.ok && Buffer.compare(r.value, memory)).toBe(0)
    expect(requests.at(-1)).toBe('END')
    expect(requests).toHaveLength(3 + Math.ceil(PICTURE_LENGTH / BLOCK_LENGTH))
  })
})
