import { describe, expect, it } from 'vitest'
import { LinkError, type Link } from '../../../serial/link'
import { PAGE_SIZE } from '../codec/image'
import { ENTRY_LENGTH } from '../codec/radioIds'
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
}

/** A radio with its list, which answers only what it is asked. */
const simulatedRadio = ({ model = 'EOPSAB.000', stopAfter = Infinity, sumError = 0, refuse = false, writeTwice = false }: Faults = {}) => {
  const memory = new Uint8Array(LIST_SPACE).fill(0xff)
  let output: Uint8Array[] = []
  let page = 0
  let writing = 0
  let end = 0
  const requests: Uint8Array[] = []
  const checksum = (letter: string, length: number) => {
    const sum = sumOf(memory.subarray(0, length))
    sum[3] = (sum[3] ?? 0) + sumError
    output.push(ascii(`Checksum${letter}`), sum)
  }
  const link: Link = {
    write: (bytes) => {
      const request = String.fromCharCode(...bytes.subarray(0, 11))
      if (request.startsWith('Flash')) {
        requests.push(bytes)
        page = 0
        const pages = (bytes[17] ?? 0) * 256 + (bytes[18] ?? 0)
        writing = request === 'Flash Write' ? pages : 0
        end = pages * PAGE_SIZE
        output.push(ascii(`  ${refuse ? 'Error' : writing ? 'Write' : 'Read'}_2M_${model}`))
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

/** Made up: 17 entries, so that the second page is not full. */
const entries = Uint8Array.from({ length: 17 * ENTRY_LENGTH }, (_, i) => (i * 7) & 0x7f)
const nothing = () => undefined
const keyOf = (result: { ok: boolean; error?: { key: string } }) => result.error?.key

describe('the list of radio IDs through the cable', () => {
  it('is written with its length, then read back with the rest of its space', async () => {
    const { link, memory, requests } = simulatedRadio()
    const progress: number[][] = []
    expect(await sendRadioIds(link, entries, 17, (...step) => progress.push(step))).toEqual({ ok: true, value: undefined })
    expect(progress).toEqual([[2048, 4096], [4096, 4096]])
    const read = await receiveRadioIds(link, nothing)
    if (!read.ok) throw new Error(read.error.key)
    expect(read.value.length).toBe(LIST_SPACE)
    expect(Buffer.compare(read.value, memory)).toBe(0)
    expect(read.value.slice(0, entries.length)).toEqual(entries)
    expect(read.value.slice(entries.length, 4097)).toEqual(Uint8Array.of(...new Uint8Array(4096 - entries.length), 0xff))
    const hex = requests.map((bytes) => [String.fromCharCode(...bytes.subarray(0, 11)), Buffer.from(bytes.subarray(11)).toString('hex')])
    expect(hex).toEqual([
      ['Flash Write', `811000000000${'0002'}${'00'.repeat(12)}2b802b00${'000011'}`],
      ['Flash Read ', `811000000000${'7a12'}${'00'.repeat(12)}`],
    ])
  })

  it('writes nothing to a radio that does not accept it', async () => {
    for (const [faults, key] of [[{ model: '+DRS-300UV+' }, 'notRadio'], [{ refuse: true }, 'notAccepted']] as const) {
      const { link, memory } = simulatedRadio(faults)
      expect(keyOf(await sendRadioIds(link, entries, 17, nothing))).toBe(`radioddity/gd88:error.${key}`)
      expect(memory[0]).toBe(0xff)
    }
    const { link } = simulatedRadio()
    await expect(sendRadioIds(link, new Uint8Array(0), 0, nothing)).rejects.toThrow(RangeError)
  })

  it('reports a radio that stops, and a wrong checksum', async () => {
    expect(keyOf(await sendRadioIds(simulatedRadio({ stopAfter: 1 }).link, entries, 17, nothing))).toBe('radioddity/gd88:error.writeRefused')
    expect(keyOf(await sendRadioIds(simulatedRadio({ sumError: 1 }).link, entries, 17, nothing))).toBe('radioddity/gd88:error.writeChecksum')
    expect(keyOf(await receiveRadioIds(simulatedRadio({ stopAfter: 3 }).link, nothing))).toBe('radioddity/gd88:error.stopped')
    expect(keyOf(await receiveRadioIds(simulatedRadio({ sumError: 1 }).link, nothing))).toBe('radioddity/gd88:error.checksum')
    expect(keyOf(await receiveRadioIds(simulatedRadio({ model: '+DRS-300UV+' }).link, nothing))).toBe('radioddity/gd88:error.notRadio')
  })
})

describe('the startup image through the cable', () => {
  it('is written only in its own pages, then read back', async () => {
    const { link, memory, requests } = simulatedRadio({ writeTwice: true })
    expect((await sendStartupImage(link, entries.subarray(0, 2048), nothing)).ok).toBe(true)
    expect(memory[2048]).toBe(0xff)
    const read = await receiveStartupImage(link, nothing)
    expect(read.ok && read.value).toEqual(memory.slice(0, 21 * PAGE_SIZE))
    expect(requests.map((bytes) => Buffer.from(bytes.subarray(11)).toString('hex'))).toEqual([
      `800400000000${'0001'}${'00'.repeat(12)}`,
      `800400000000${'0015'}${'00'.repeat(12)}`,
    ])
  })
})
