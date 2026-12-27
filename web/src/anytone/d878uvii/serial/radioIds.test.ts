import { describe, expect, it } from 'vitest'
import { LinkError, type Link } from '../../../serial/link'
import { decodeRadioIds } from '../codec/radioIds'
import { bcdBytes, numberBytes } from '../codec/image'
import { IDENTITY } from '../codec/sample.test-helper'
import { receiveRadioIds } from './radioIds'

const entry = (dmrId: number, ...texts: string[]): number[] => [0, ...bcdBytes(dmrId), 0, ...new TextEncoder().encode(texts.map((text) => `${text}\0`).join(''))]
/** About 180,000 bytes, so that an entry goes on in the second bank. */
const COUNT = 4_000
const data = Array.from({ length: COUNT }, (_, i) => entry(2_000_000 + i, 'Ann Example', 'Town', 'N0CALL', 'West', 'Italy', '')).flat()

/** A radio with a list; `count` is how many entries it tells. */
const simulatedRadio = (count: number, memory: readonly number[] = data) => {
  let output: number[] = []
  const asked: number[] = []
  const byteAt = (address: number): number => {
    if (address < 0x5500000) return [...numberBytes(count, 4), ...numberBytes(0x5500000 + Math.floor(memory.length / 100_000) * 0x40000 + (memory.length % 100_000), 4), 0, 0, 0, 0, 0, 0, 0, 0][address - 0x4840000] ?? 0xff
    const offset = address - 0x5500000
    // Between the banks there is something else.
    return offset % 0x40000 >= 100_000 ? 0xee : (memory[Math.floor(offset / 0x40000) * 100_000 + (offset % 0x40000)] ?? 0)
  }
  const link: Link = {
    write: (bytes) => {
      const request = String.fromCharCode(...bytes)
      if (request === 'PROGRAM') output.push(0x51, 0x58, 0x06)
      else if (request === '\x02') output.push(...IDENTITY)
      else if (request === 'END') output.push(0x06)
      else if (bytes[0] === 0x52) {
        const address = new DataView(bytes.buffer, bytes.byteOffset).getUint32(1)
        asked.push(address)
        const body = [...bytes.subarray(1), ...Array.from({ length: bytes[5] ?? 0 }, (_, i) => byteAt(address + i))]
        output.push(0x57, ...body, body.reduce((a, b) => a + b, 0) & 0xff, 0x06)
      }
      return Promise.resolve()
    },
    read: (length) => {
      if (output.length < length) return Promise.reject(new LinkError('timeout'))
      const out = Uint8Array.from(output.slice(0, length))
      output = output.slice(length)
      return Promise.resolve(out)
    },
  }
  return { link, asked }
}

describe('receiveRadioIds', () => {
  it('reads the entries across the banks, and nothing after the last one', async () => {
    const { link, asked } = simulatedRadio(COUNT)
    const progress: number[][] = []
    const r = await receiveRadioIds(link, (...step) => progress.push(step))
    const list = r.ok ? decodeRadioIds(r.value).list : []
    expect(list).toHaveLength(COUNT)
    expect(list.every((e, i) => e.dmrId === 2_000_000 + i && e.callsign === 'N0CALL' && e.country === 'Italy')).toBe(true)
    expect(list[0]).toEqual({ dmrId: 2_000_000, callsign: 'N0CALL', name: 'Ann Example', city: 'Town', state: 'West', country: 'Italy' })
    expect(progress[0]?.[1]).toBe(data.length)
    expect(progress.at(-1)).toEqual([data.length, data.length])
    expect(asked.every((address) => address % 16 === 0)).toBe(true)
    expect(Math.max(...asked)).toBeLessThan(0x5540000 + data.length - 100_000)
  })

  it('puts back in their columns the texts of a list made with first and last name apart', () => {
    const { list } = decodeRadioIds(Uint8Array.from([...entry(5, 'Ann', 'Example', 'N0CALL', 'Town', 'West', 'Italy'), ...entry(6, 'Bob', '', 'N0CALL', 'Town', '', 'Italy')]))
    expect(list[0]).toEqual({ dmrId: 5, callsign: 'N0CALL', name: 'Ann Example', city: 'Town', state: 'West', country: 'Italy' })
    expect(list[1]).toMatchObject({ name: 'Bob', city: 'Town', state: '', country: 'Italy' })
  })

  it('reads only the size of an empty list, and refuses one that does not match it', async () => {
    for (const none of [0, 0xffffffff]) {
      const { link, asked } = simulatedRadio(none)
      expect(await receiveRadioIds(link, () => undefined)).toEqual({ ok: true, value: new Uint8Array(0) })
      expect(asked).toEqual([0x4840000])
    }
    for (const [count, memory] of [[COUNT + 1, data], [600_000, data], [3, new Array<number>(500).fill(0xff)]] as const) {
      expect(await receiveRadioIds(simulatedRadio(count, memory).link, () => undefined)).toMatchObject({ error: { key: 'anytone/d878uvii:error.damagedList' } })
    }
  })
})
