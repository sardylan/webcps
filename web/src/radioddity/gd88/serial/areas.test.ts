import { describe, expect, it } from 'vitest'
import { LinkError, type Link } from '../../../serial/link'
import { PAGE_SIZE } from '../codec/image'
import { sampleBytes } from '../codec/sample.test-helper'
import type { ListKind } from '../../../codec/radioIds'
import { encodeRadioIds, ENTRY_LENGTHS } from '../codec/radioIds'
import { sendImage } from './image'
import { LIST_SPACE, receiveRadioIds, sendRadioIds } from './radioIds'
import { receiveStartupImage, sendStartupImage } from './startupImage'

const ascii = (text: string) => new TextEncoder().encode(text)
const sumOf = (bytes: Uint8Array) => {
  let sum = 0
  for (const byte of bytes) sum += byte
  return new Uint8Array(Uint32Array.of(sum).buffer).reverse()
}

interface Faults {
  model?: string
  /** Stops answering after this many pages. */
  stopAfter?: number
  sumError?: number
  refuse?: boolean
  /** Answers the last page as the others, before the checksum. */
  writeTwice?: boolean
  /** In update mode: it does not name its model, and takes the shorter request to write. */
  loader?: boolean
}

/** A radio with its list, which answers only what it is asked. A request in the middle of a transfer only ends it. */
const simulatedRadio = ({ model = 'EOPSAB.000', stopAfter = Infinity, sumError = 0, refuse = false, writeTwice = false, loader = false }: Faults = {}) => {
  const memory = new Uint8Array(LIST_SPACE).fill(0xff)
  let output: Uint8Array[] = []
  let page = 0
  let writing = 0
  let end = 0
  let busy = false
  const requests: Uint8Array[] = []
  const checksum = (letter: string, length: number) => {
    const sum = sumOf(memory.subarray(0, length))
    sum[3] = (sum[3] ?? 0) + sumError
    output.push(ascii(`Checksum${letter}`), sum)
    busy = false
  }
  const link: Link = {
    write: (bytes) => {
      const request = String.fromCharCode(...bytes.subarray(0, 11))
      if (request.startsWith('Flash') && busy) {
        busy = false
      } else if (request.startsWith('Flash')) {
        busy = true
        requests.push(bytes)
        page = 0
        const pages = (bytes[17] ?? 0) * 256 + (bytes[18] ?? 0)
        writing = request === 'Flash Write' ? pages : 0
        end = pages * PAGE_SIZE
        output.push(ascii(`  ${refuse ? 'Error' : writing ? 'Write' : 'Read'}_2M_${loader ? 'V1.08BZSRJun  3 2020' : model}`))
      } else if (page < stopAfter) {
        if (writing) {
          memory.set(bytes, page++ * PAGE_SIZE)
          if (page < writing || writeTwice) output.push(ascii('Write'))
          if (page === writing) checksum('W', end)
        } else if (page * PAGE_SIZE < end) {
          output.push(memory.subarray(page * PAGE_SIZE, ++page * PAGE_SIZE))
        } else {
          checksum('R', end)
        }
      }
      return Promise.resolve()
    },
    read: (count) => {
      const all = output.length === 1 && output[0] ? output[0] : Uint8Array.of(...output.flatMap((part) => [...part]))
      if (all.length < count) {
        return Promise.reject(new LinkError('timeout'))
      }
      output = all.length > count ? [all.subarray(count)] : []
      return Promise.resolve(all.slice(0, count))
    },
  }
  return { link, memory, requests }
}

/** Made up: 17 entries, so that the second page of a full list is not full. */
const listOf = (kind: ListKind) =>
  encodeRadioIds(Array.from({ length: 17 }, (_, i) => ({ dmrId: 1000 + i, callsign: 'N0CALL', name: 'Ann', city: 'Town', state: '', country: 'Italy' })), kind)
const entries = listOf('full')
const nothing = () => undefined
const keyOf = (result: { ok: boolean; error?: { key: string } }) => result.error?.key

describe('the list of radio IDs through the cable', () => {
  it('is written with its kind and length, then read back up to its end', async () => {
    for (const [kind, pages] of [['full', 2], ['simple', 1]] as const) {
      const { link, memory, requests } = simulatedRadio()
      const bytes = listOf(kind)
      const progress: number[][] = []
      expect(await sendRadioIds(link, bytes, 17, kind, (...step) => progress.push(step))).toEqual({ ok: true, value: undefined })
      expect(progress.at(-1)).toEqual([pages * PAGE_SIZE, pages * PAGE_SIZE])
      const read = await receiveRadioIds(link, nothing)
      expect(read.ok && read.value).toEqual(memory.slice(0, pages * PAGE_SIZE))
      expect(memory.slice(0, bytes.length)).toEqual(bytes)
      const hex = requests.map((request) => [String.fromCharCode(...request.subarray(0, 11)), Buffer.from(request.subarray(11)).toString('hex')])
      expect(hex).toEqual([
        ['Flash Write', `811000000000000${pages}${'00'.repeat(12)}2b${ENTRY_LENGTHS[kind].toString(16)}2b00${'000011'}`],
        ['Flash Read ', `811000000000${'7a12'}${'00'.repeat(12)}`],
      ])
      // The transfer left half way is ended: the radio answers the next one.
      expect((await sendRadioIds(link, bytes, 17, kind, nothing)).ok).toBe(true)
    }
  })

  it('is read whole, with its checksum, when it fills its space', async () => {
    const full = (faults?: Faults) => {
      const radio = simulatedRadio(faults)
      for (let i = 0; i < LIST_SPACE / 128; i++) radio.memory.set([(i + 1) & 0xff, ((i + 1) >> 8) & 0xff, (i + 1) >> 16, 0x4e, 0x2c, 0], i * 128)
      return radio
    }
    const read = await receiveRadioIds(full().link, nothing)
    expect(read.ok && read.value.length).toBe(LIST_SPACE)
    expect(keyOf(await receiveRadioIds(full({ sumError: 1 }).link, nothing))).toBe('radioddity/gd88:error.checksum')
  })

  it('is refused when its IDs are not in order', async () => {
    const { link, memory } = simulatedRadio()
    memory.set(entries)
    memory[5 * 128 + 2] = 0x40
    expect(keyOf(await receiveRadioIds(link, nothing))).toBe('radioddity/gd88:error.damagedList')
  })

  it('writes nothing to a radio that does not accept it', async () => {
    for (const [faults, key] of [[{ model: '+DRS-300UV+' }, 'notRadio'], [{ refuse: true }, 'notAccepted']] as const) {
      const { link, memory } = simulatedRadio(faults)
      expect(keyOf(await sendRadioIds(link, entries, 17, 'full', nothing))).toBe(`radioddity/gd88:error.${key}`)
      expect(memory[0]).toBe(0xff)
    }
    const { link } = simulatedRadio()
    await expect(sendRadioIds(link, new Uint8Array(0), 0, 'full', nothing)).rejects.toThrow(RangeError)
  })

  it('reports a radio that stops, and a wrong checksum', async () => {
    expect(keyOf(await sendRadioIds(simulatedRadio({ stopAfter: 1 }).link, entries, 17, 'full', nothing))).toBe('radioddity/gd88:error.writeRefused')
    expect(keyOf(await sendRadioIds(simulatedRadio({ sumError: 1 }).link, entries, 17, 'full', nothing))).toBe('radioddity/gd88:error.writeChecksum')
    expect(keyOf(await receiveRadioIds(simulatedRadio({ stopAfter: 0 }).link, nothing))).toBe('radioddity/gd88:error.stopped')
    expect(keyOf(await receiveStartupImage(simulatedRadio({ sumError: 1 }).link, nothing))).toBe('radioddity/gd88:error.checksum')
    expect(keyOf(await receiveRadioIds(simulatedRadio({ model: '+DRS-300UV+' }).link, nothing))).toBe('radioddity/gd88:error.notRadio')
  })
})

describe('the image through the cable', () => {
  const image = sampleBytes()

  it('is written whole, byte for byte', async () => {
    for (const writeTwice of [false, true]) {
      const { link, memory, requests } = simulatedRadio({ writeTwice })
      const progress: number[][] = []
      expect((await sendImage(link, image, (...step) => progress.push(step))).ok).toBe(true)
      expect(memory.slice(0, image.length)).toEqual(image)
      expect(memory[image.length]).toBe(0xff)
      expect(progress.at(-1)).toEqual([image.length, image.length])
      expect(requests.map((bytes) => Buffer.from(bytes).toString('hex'))).toEqual([
        `${Buffer.from('Flash Write').toString('hex')}003c000000000038${'00'.repeat(12)}`,
      ])
    }
  })

  it('is not written to a radio that does not accept it, and tells when it is not complete', async () => {
    for (const [faults, key] of [[{ model: '+DRS-300UV+' }, 'notRadio'], [{ refuse: true }, 'notAccepted']] as const) {
      const { link, memory } = simulatedRadio(faults)
      expect(keyOf(await sendImage(link, image, nothing))).toBe(`radioddity/gd88:error.${key}`)
      expect(memory.every((byte) => byte === 0xff)).toBe(true)
    }
    expect(keyOf(await sendImage(simulatedRadio({ stopAfter: 3 }).link, image, nothing))).toBe('radioddity/gd88:error.writeRefused')
    expect(keyOf(await sendImage(simulatedRadio({ sumError: 1 }).link, image, nothing))).toBe('radioddity/gd88:error.writeChecksum')
    for (const length of [0, 100, 256 * PAGE_SIZE]) {
      await expect(sendImage(simulatedRadio().link, new Uint8Array(length), nothing)).rejects.toThrow(RangeError)
    }
  })
})

describe('the startup image through the cable', () => {
  const HEADER = [0x10, 0x10, 0, 160, 0, 48, 1, 0x1b]
  const picture = new Uint8Array(2 * PAGE_SIZE).fill(7)
  picture.set(HEADER)
  const withPicture = (faults: Faults) => {
    const radio = simulatedRadio({ writeTwice: true, ...faults })
    radio.memory.set(HEADER)
    return radio
  }

  it('is written only in its own pages, in update mode, then read back in any mode', async () => {
    const { link, memory, requests } = withPicture({ loader: true })
    expect((await sendStartupImage(link, picture, nothing)).ok).toBe(true)
    expect(memory[picture.length]).toBe(0xff)
    const read = await receiveStartupImage(link, nothing)
    expect(read.ok && read.value).toEqual(memory.slice(0, 21 * PAGE_SIZE))
    expect(requests.map((bytes) => Buffer.from(bytes).toString('latin1').slice(0, 11) + Buffer.from(bytes.subarray(11)).toString('hex'))).toEqual([
      `Flash Read 8004000000000001${'00'.repeat(12)}`,
      'Flash Write8004000000000002',
      `Flash Read 8004000000000015${'00'.repeat(12)}`,
    ])
    expect((await receiveStartupImage(withPicture({}).link, nothing)).ok).toBe(true)
  })

  it('is not written in normal mode, nor over another kind of picture', async () => {
    const normal = withPicture({})
    expect(keyOf(await sendStartupImage(normal.link, picture, nothing))).toBe('radioddity/gd88:startup.notUpdateMode')
    const other = withPicture({ loader: true })
    other.memory[5] = 128
    expect(keyOf(await sendStartupImage(other.link, picture, nothing))).toBe('radioddity/gd88:startup.otherPicture')
    // The other half of the radio, blank there.
    expect(keyOf(await sendStartupImage(simulatedRadio({ loader: true }).link, picture, nothing))).toBe('radioddity/gd88:startup.otherPicture')
    for (const { memory, requests } of [normal, other]) {
      expect(memory[HEADER.length]).toBe(0xff)
      expect(requests.length).toBe(1)
    }
  })

  it('is the only part written in update mode', async () => {
    const { link, memory } = simulatedRadio({ loader: true })
    expect(keyOf(await sendImage(link, sampleBytes(), nothing))).toBe('radioddity/gd88:error.notRadio')
    expect(memory[0]).toBe(0xff)
  })
})
