import { describe, expect, it } from 'vitest'
import { readChannel, usesTxColorCodes, withTxColorCodes } from './channel'
import { bytesAt, patchImage, type Area, type D878Image } from './image'
import { loadRdt, saveRdt } from './rdt'
import { sampleBytes } from './sample.test-helper'
import { areasInUse } from './used'
import * as rowTables from './rowTables'

// With 5-tone codes at the start and the end: the file says nothing of them when there are none.
const image = patchImage({ fileName: 'a.rdt', bytes: sampleBytes() }, [[0x24c1040, [0, 1, 2, 70, 0x12]], [0x24c1060, [0, 0, 3, 50, 0x1a, 0x30]]])
const file = saveRdt(image)
const loaded = (bytes: Uint8Array): D878Image => {
  const result = loadRdt('a.rdt', bytes)
  if (!result.ok) throw new Error(result.error.key)
  return result.value
}
const ascii = (text: string): number[] => [...new TextEncoder().encode(text)]
const indexOf = (bytes: Uint8Array, part: readonly number[]): number => bytes.findIndex((_, i) => part.every((byte, j) => bytes[i + j] === byte))

describe('a file of the original program', () => {
  it('has its version at both ends, its length and the radio', () => {
    expect([...file.subarray(0, 5)]).toEqual(ascii('V1303'))
    expect([...file.subarray(-5)]).toEqual(ascii('V1303'))
    expect(new DataView(file.buffer).getUint32(5, true)).toBe(file.length - 14)
    expect([...file.subarray(9, 23)]).toEqual([...ascii('D878UVII'), 0, 0, ...ascii('V101')])
  })

  it('packs the talk groups in 7 bits for each character', () => {
    // Local: ID 9, first place, group; then "Local" and five empty texts, 70 bits.
    expect(indexOf(file, [9, 0, 0, 1, 0, 0x10, 0xcc, 0xf7, 0x38, 0xcc, 0x06, 0, 0, 0, 0])).toBeGreaterThan(0)
  })

  it('has the number of the channel selected in a zone, not its position in it', () => {
    // Three members, then the first and the third of them, selected on the two sides.
    expect(indexOf(file, [3, 0, 0, 1, 0, 200, 0, 0, 0, 200, 0])).toBeGreaterThan(0)
  })

  it('gives back everything in use, and is the same when saved again', () => {
    const back = loaded(file)
    expect(saveRdt(back)).toEqual(file)
    const same = ([address, length]: Area) => expect([...bytesAt(back, address, length)], address.toString(16)).toEqual([...bytesAt(image, address, length)])
    // Besides the color codes for transmitting, which the sample is too old to have.
    const codes = withTxColorCodes(image)
    for (const [address, length] of areasInUse(image)) {
      expect([...bytesAt(back, address, length)], address.toString(16)).toEqual([...bytesAt(codes, address, length)])
    }
    for (const table of Object.values(rowTables).flatMap((t) => (typeof t === 'object' && 'used' in t ? [t] : []))) {
      expect(table.used(back), table.id).toEqual(table.used(image))
      for (const place of table.used(image)) for (const cell of table.cells(image, place).keys()) expect(table.cells(back, place)[cell]?.value, table.id).toEqual(table.cells(image, place)[cell]?.value)
    }
    for (const area of [[0x24c1300, 0x80], [0x2500100, 0x400], [0x2500600, 0x30], [0x2501000, 0x105], [0x2501400, 0x73]] as const) same(area)
  })

  it('keeps every setting that is changed', () => {
    // Each byte of the general settings that the file has, with a value that every width can hold.
    for (const address of [0x2500000, 0x2500014, 0x2500045, 0x25000ae, 0x25000bc, 0x25000ee, 0x2501421, 0x2501472, 0x25010cd, 0x2501104, 0x24c1080, 0x24c1415]) {
      const changed = patchImage(image, [[address, [1]]])
      expect([...bytesAt(loaded(saveRdt(changed)), address, 1)], address.toString(16)).toEqual([1])
    }
  })

  it('is refused from another version, cut, or with something more', () => {
    const with2 = (at: number, byte: number) => Object.assign(file.slice(), { [at]: byte })
    expect(loadRdt('a', with2(4, 0x32))).toMatchObject({ ok: false, error: { key: 'anytone/d878uvii:error.rdtVersion' } })
    for (const bytes of [file.subarray(0, 900), Uint8Array.of(...file, 0), with2(5, 0), with2(file.length - 1, 0)]) {
      expect(loadRdt('a', bytes)).toMatchObject({ ok: false, error: { key: 'anytone/d878uvii:error.damaged' } })
    }
    // The right length, with a field less.
    const shorter = Uint8Array.of(...file.subarray(0, 40), ...file.subarray(41))
    new DataView(shorter.buffer).setUint32(5, shorter.length - 14, true)
    expect(loadRdt('a', shorter).ok).toBe(false)
  })
})

describe('the color codes for transmitting', () => {
  it('are the ones received in a memory from an older firmware', () => {
    expect(usesTxColorCodes(image)).toBe(false)
    expect([readChannel(image, 1).txColorCode, readChannel(loaded(file), 1).txColorCode]).toEqual([0, 1])
  })

  it('are kept when the memory has them', () => {
    const own = patchImage(image, [[0x802043, [7]]])
    expect(withTxColorCodes(own)).toBe(own)
    expect([0, 1].map((place) => readChannel(loaded(saveRdt(own)), place).txColorCode)).toEqual([0, 7])
  })
})
