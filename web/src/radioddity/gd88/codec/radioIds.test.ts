import { describe, expect, it } from 'vitest'
import type { RadioId } from '../../../codec/radioIds'
import { decodeRadioIds, encodeRadioIds, followRadioIds } from './radioIds'

const list: readonly RadioId[] = [
  { dmrId: 1000001, callsign: 'N0CALL', name: 'Bob', city: 'The "Hill"', state: 'West', country: 'France' },
  { dmrId: 2000002, callsign: 'N0CALL', name: 'Ann Example', city: 'Town, North', state: '', country: 'Italy' },
]

describe('the list of radio IDs in the GD-88', () => {
  it('is the same in the radio, up to the end of the list', () => {
    const entries = list.map((entry) => ({ ...entry, city: 'Town' }))
    const bytes = encodeRadioIds(entries, 'full')
    expect(bytes).toHaveLength(256)
    expect([...bytes.subarray(0, 10)]).toEqual([0x41, 0x42, 0x0f, ...new TextEncoder().encode('N0CALL,')])
    expect(decodeRadioIds(bytes)).toEqual({ kind: 'full', list: entries })
    // Zeros, erased memory, or an older list after it.
    for (const rest of [new Uint8Array(256), new Uint8Array(256).fill(0xff), bytes]) {
      expect(decodeRadioIds(Uint8Array.of(...bytes, ...rest)).list).toEqual(entries)
    }
    expect(decodeRadioIds(new Uint8Array(2048).fill(0xff)).list).toEqual([])
  })

  it('fits the texts in the radio', () => {
    const [entry] = decodeRadioIds(encodeRadioIds([{ ...list[1]!, name: 'Zoë 名', country: 'x'.repeat(200) }], 'full')).list
    expect(entry).toMatchObject({ callsign: 'N0CALL', name: 'Zoe ', city: 'Town  North' })
    expect(entry?.country).toMatch(/^x+$/)
  })

  it('has a simple kind with only the callsigns', () => {
    // The first byte of the second ID is a comma as text.
    const entries = [{ ...list[0]!, dmrId: 5 }, { ...list[1]!, dmrId: 0x12c, callsign: 'N0CALL-TOO-LONG' }]
    const bytes = encodeRadioIds(entries, 'simple')
    expect([...bytes]).toEqual([5, 0, 0, ...new TextEncoder().encode('N0CALL'), ...new Uint8Array(7), 0x2c, 1, 0, ...new TextEncoder().encode('N0CALL-TOO-L'), 0])
    const read = decodeRadioIds(Uint8Array.of(...bytes, ...new Uint8Array(2016)))
    expect(read.kind).toBe('simple')
    expect(read.list.map((e) => [e.dmrId, e.callsign, e.name])).toEqual([[5, 'N0CALL', ''], [0x12c, 'N0CALL-TOO-L', '']])
  })

  it('is followed to its end while it arrives', () => {
    for (const kind of ['full', 'simple'] as const) {
      const inPage = kind === 'full' ? 16 : 128
      const pageFrom = (first: number, count: number, rest = 0) => {
        const page = new Uint8Array(2048).fill(rest)
        page.set(encodeRadioIds(Array.from({ length: count }, (_, i) => ({ ...list[0]!, dmrId: first + i })), kind))
        return page
      }
      const follow = (...pages: Uint8Array[]) => {
        const next = followRadioIds()
        return pages.map((page) => next(page))
      }
      expect(follow(pageFrom(1000, inPage), pageFrom(2000, 3))).toEqual(['more', 'end'])
      expect(follow(pageFrom(1000, 1, 0xff))).toEqual(['end'])
      // An older list right after a full page, erased memory, and no list.
      expect(follow(pageFrom(1000, inPage), pageFrom(500, inPage))).toEqual(['more', 'end'])
      expect(follow(pageFrom(1000, inPage), new Uint8Array(2048).fill(0xff))).toEqual(['more', 'end'])
      expect(follow(new Uint8Array(2048))).toEqual(['end'])
      // One wrong bit in an ID, up or down, or an ID lost.
      for (const [at, value] of [[2, 0x40], [1, 0], [0, 0]] as const) {
        const page = pageFrom(1000, inPage)
        page[at + (2048 / inPage) * 5] = value
        if (at === 0) page[1 + (2048 / inPage) * 5] = 0
        expect(follow(page)).toEqual(['damaged'])
      }
    }
  })
})
