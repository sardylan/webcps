import { describe, expect, it } from 'vitest'
import { fieldOf, readForm, saveForm, writeField } from '../../../codec/settings'
import type { Result } from '../../../codec/result'
import { removeItems, rowItems, TALK_GROUP_ITEMS } from './arrange'
import { readChannel, writeChannel } from './channel'
import { channelSettings } from './channelSettings'
import { AREAS, bytesAt, loadImage, offsetOf, patchImage, type Area, type D878Image } from './image'
import { BLANK, pixelsOf, readPicture, withPixels } from './pictures'
import type { Cell, RowTable, TextCell } from './rows'
import * as tables from './rowTables'
import { sampleBytes } from './sample.test-helper'
import { settingsOf, SETTINGS_PARTS, textsOf } from './settings'
import { CHANNELS } from './tables'
import { FIRST_AREAS } from './used'

const must = <T>(result: Result<T>): T => {
  if (!result.ok) throw new Error(result.error.key)
  return result.value
}
const image = must(loadImage('radio.bin', sampleBytes()))
const at = (of: D878Image, address: number, length = 1) => [...bytesAt(of, address, length)]
const same = (a: D878Image, b: D878Image): boolean => Buffer.compare(a.bytes, b.bytes) === 0
const ALL = Object.values(tables).filter((t): t is RowTable => typeof t === 'object' && 'cells' in t)
const random = Uint8Array.from({ length: 32 }, (_, i) => i + 1)
const textOf = (cell: Cell | undefined): TextCell => {
  if (!cell || 'options' in cell) throw new Error('not a text')
  return cell
}
const values = (table: RowTable, place: number, of = image) => table.cells(of, place).map((cell) => cell.value)
const write = (table: RowTable, place: number, cell: number, text: string, of = image) => textOf(table.cells(of, place)[cell]).write(text)

describe('the small tables', () => {
  it('are 17, each with bytes of its own that the radio is asked for', () => {
    expect(ALL).toHaveLength(17)
    const inside = (areas: readonly Area[], address: number, length: number) => areas.some(([start, size]) => address >= start && address + length <= start + size)
    const taken = new Map<number, string>()
    for (const { id, areas } of ALL) {
      for (const [start, length] of areas) {
        expect(inside(AREAS, start, length) && inside(FIRST_AREAS, start, length), id).toBe(true)
        for (let i = start; i < start + length; i++) {
          expect(taken.get(i), `${id} at ${i.toString(16)}`).toBeUndefined()
          taken.set(i, id)
        }
      }
    }
    // Nor do they share any with the settings.
    const offsets = new Map([...taken].map(([address, id]) => [offsetOf(address), id]))
    const [zeros, ones] = [new Uint8Array(image.bytes.length), new Uint8Array(image.bytes.length).fill(0xff)]
    for (const s of SETTINGS_PARTS.flatMap((part) => settingsOf(image, part))) {
      s.write(zeros, 0xffffff % 100_000_000)
      s.write(ones, 0)
    }
    for (const s of SETTINGS_PARTS.flatMap(textsOf)) writeField(zeros, s, fieldOf(ones, s))
    for (const [offset, id] of offsets) expect([zeros[offset], ones[offset]], id).toEqual([0, 0xff])
  })

  it.each(ALL.map((table) => [table.id, table] as const))('%s: adding, changing nothing and removing leaves the rest as it was', (_, table) => {
    const outside = (next: D878Image): boolean => {
      const back = patchImage(next, table.areas.map(([start, length]) => [start, bytesAt(image, start, length)]))
      return same(back, image)
    }
    const place = Array.from({ length: table.count }, (_, p) => p).find((p) => !table.used(image).includes(p))
    const next = table.add && place !== undefined ? table.add(image, place, random) : image
    if (table.add && place !== undefined) {
      expect(table.used(next)).toContain(place)
      expect(table.used(next)).toHaveLength(table.used(image).length + 1)
      expect(outside(next)).toBe(true)
      const removed = table.remove?.(next, place) ?? next
      expect(table.used(removed)).toEqual(table.used(image))
      expect(outside(removed)).toBe(true)
    }
    for (const row of table.used(next)) {
      for (const cell of table.cells(next, row)) {
        expect(same('options' in cell ? cell.write(cell.value) : must(cell.write(cell.value)), next)).toBe(true)
        // A new record holds only values that can be chosen or typed.
        if ('options' in cell && row === place) expect(cell.options.map(([code]) => code)).toContain(cell.value)
      }
    }
  })
})

describe('the 5-tone codes of the radio', () => {
  it('have a digit in each byte, but two when sent at the start or the end', () => {
    expect(at(must(write(tables.FIVE_TONE_OWN, 0, 1, '1A3')), 0x24c1023, 5)).toEqual([3, 0, 1, 10, 3])
    expect(at(must(write(tables.FIVE_TONE_OWN, 1, 1, '1A3')), 0x24c1042, 5)).toEqual([3, 0, 0x1a, 0x30, 0])
  })
})

describe('the encryption keys', () => {
  it('are read, and written at the start of their field', () => {
    expect(values(tables.AES_KEYS, 1)).toEqual(['0102030405060708090A0B0C0D0E0F10'])
    expect(values(tables.ARC4_KEYS, 0)).toEqual(['ABCDEF0123'])
    expect(tables.BASIC_KEYS.used(image)).toEqual([1])
    expect(values(tables.BASIC_KEYS, 1)).toEqual(['0002', '1234'])
    const long = must(write(tables.AES_KEYS, 1, 0, 'F'.repeat(64)))
    expect(at(long, 0x24c4040, 36)).toEqual([2, ...new Array<number>(32).fill(255), 0, 64, 0])
    expect(at(must(write(tables.AES_KEYS, 1, 0, '0A'.repeat(16), long)), 0x24c4040, 36)).toEqual([2, ...new Array<number>(16).fill(10), ...new Array<number>(16).fill(0), 0, 32, 0])
    expect(at(must(write(tables.BASIC_KEYS, 1, 1, 'BEEF')), 0x24c1838, 2)).toEqual([0xbe, 0xef])
  })

  it('refuse another length, and are random when new', () => {
    const errorOf = (result: Result<unknown>) => (result.ok ? null : result.error.key)
    expect([write(tables.AES_KEYS, 1, 0, 'ABC'), write(tables.ARC4_KEYS, 0, 0, 'ABC'), write(tables.ARC4_KEYS, 0, 0, 'XYZ')].map(errorOf)).toEqual([
      'anytone/d878uvii:error.keyLengths', 'anytone/d878uvii:error.keyLength', 'error.nameCharacter',
    ])
    const next = tables.AES_KEYS.add?.(image, 0, random) ?? image
    expect(at(next, 0x24c4000, 36)).toEqual([1, ...random, 0, 64, 0])
    expect(at(next, 0x24c8000)).toEqual([0b11])
  })

  it('are taken from the channels that use them when removed', () => {
    const more = { menu: channelSettings(image, 1, false, true), texts: [] }
    const bytes = saveForm(image.bytes, more, { ...readForm(image.bytes, more), aesKey: '2', basicKey: '2', extendedType: '1' }).bytes
    const next = { ...image, bytes }
    expect([at(next, 0x800062), at(next, 0x80007a), at(next, 0x80007b)]).toEqual([[2], [2], [0b100000]])
    const without = removeItems(removeItems(next, rowItems(tables.AES_KEYS), [1]), rowItems(tables.BASIC_KEYS), [1])
    expect([at(without, 0x800062), at(without, 0x80007a)]).toEqual([[0], [0]])
  })
})

describe('the other settings of a channel', () => {
  it('have bits of their own, apart from the ones of the dialog', () => {
    const all = channelSettings(image, 0, true, true)
    expect(new Set(all.map((s) => s.id)).size).toBe(all.length)
    const start = offsetOf(CHANNELS.record(0))
    const taken = new Uint8Array(64)
    for (const s of all) {
      const bytes = image.bytes.slice()
      // Everything the setting can change, over the record filled with 0.
      bytes.fill(0, start, start + 64)
      s.write(bytes, 0xff)
      const mask = bytes.subarray(start, start + 64)
      mask.forEach((bits, i) => {
        expect((taken[i] ?? 0) & bits, s.id).toBe(0)
        taken[i] = (taken[i] ?? 0) | bits
      })
    }
    const next = { ...image, bytes: image.bytes.slice() }
    for (const s of all) s.write(next.bytes, s.read(next.bytes) ^ 1)
    expect(readChannel(next, 0)).toEqual(readChannel(image, 0))
    expect(same(must(writeChannel(next, 0, readChannel(next, 0))), next)).toBe(true)
  })
})

describe('the tables that refer to others', () => {
  it('forget the talk group of a hot key when it is removed', () => {
    expect(values(tables.HOT_KEYS, 1)).toEqual([0, 0, 1, 0, '3', ''])
    expect(values(tables.HOT_KEYS, 0)).toEqual([1, 1, 0, 0xff, '', ''])
    expect(at(removeItems(image, TALK_GROUP_ITEMS, [2]), 0x25c0534, 4)).toEqual([255, 255, 255, 255])
  })

  it('offer the offsets to the settings, which lose a removed one', () => {
    expect(tables.offsetOptions(image)).toEqual([[0, '1 - 0.6000 MHz'], [1, '2 - 5.0000 MHz']])
    expect([at(image, 0x2501422), at(removeItems(image, rowItems(tables.REPEATER_OFFSETS), [1]), 0x2501422)]).toEqual([[1], [255]])
    expect(at(must(write(tables.REPEATER_OFFSETS, 0, 0, '1.6')), 0x24c2000, 4)).toEqual([0, 0x71, 0x02, 0])
    expect(write(tables.REPEATER_OFFSETS, 0, 0, '0').ok).toBe(false)
  })
})

describe('the other small tables', () => {
  it('hold FM stations in units of 100 Hz', () => {
    expect(tables.FM_STATIONS.used(image)).toEqual([0, 2])
    expect(values(tables.FM_STATIONS, 0)).toEqual(['93.8000', 1])
    expect(values(tables.FM_STATIONS, 2)).toEqual(['105.0000', 0])
    expect(at(must(write(tables.FM_STATIONS, 2, 0, '99.95')), 0x2480008, 4)).toEqual([0, 0x99, 0x95, 0])
    expect(write(tables.FM_STATIONS, 0, 0, '120').ok).toBe(false)
  })

  it('hold codes with their length', () => {
    expect(values(tables.ANALOG_CONTACTS, 4)).toEqual(['Contact', '123'])
    expect(at(must(write(tables.ANALOG_CONTACTS, 4, 1, '4567')), 0x2940060, 8)).toEqual([0x45, 0x67, 0, 0, 0, 0, 0, 4])
    expect(at(tables.ANALOG_CONTACTS.add?.(image, 0, random) ?? image, 0x2900000, 3)).toEqual([0, 4, 255])
    expect(values(tables.DTMF_CODES, 0)).toEqual(['1A*#'])
    const codes = tables.FIVE_TONE_CODES.add?.(image, 0, random) ?? image
    expect(values(tables.FIVE_TONE_CODES, 0, codes)).toEqual(['Code1', 0, '12345', '70'])
    expect(at(must(write(tables.FIVE_TONE_CODES, 0, 2, 'ABC', codes)), 0x24c0002, 5)).toEqual([3, 70, 0xab, 0xc0, 0])
    const tones = tables.TWO_TONE_CODES.add?.(image, 0, random) ?? image
    expect(values(tables.TWO_TONE_CODES, 0, tones)).toEqual(['Code1', '1000.0', '1500.0'])
    expect(at(must(write(tables.TWO_TONE_CODES, 0, 1, '321.7', tones)), 0x24c1100, 2)).toEqual([0x91, 0x0c])
  })

  it('hold a position and a radius', () => {
    const next = tables.GPS_ROAMING.add?.(image, 0, random) ?? image
    expect(values(tables.GPS_ROAMING, 0, next)).toEqual([1, 0xff, '0.0000', '0.0000', '1000'])
    expect(at(must(write(tables.GPS_ROAMING, 0, 2, '-39.5125', next)), 0x2504000, 14)).toEqual([1, 255, 39, 30, 75, 1, 0, 0, 0, 0, 0, 0, 0xe8, 3])
  })
})

describe('a picture', () => {
  it('goes by columns, and is the same once its pixels are put back', () => {
    const bytes = Uint8Array.from({ length: BLANK.bytes.length }, (_, i) => (i * 37 + (i >> 8)) & 0xff)
    // The second pixel stored is under the first one: pure green.
    bytes.set([0xf8, 0x00, 0x07, 0xe0])
    const picture = must(readPicture(bytes))
    const pixels = pixelsOf(picture)
    expect([...pixels.subarray(0, 4)]).toEqual([255, 0, 0, 255])
    expect([...pixels.subarray(160 * 4, 160 * 4 + 4)]).toEqual([0, 255, 0, 255])
    expect(Buffer.compare(withPixels(BLANK, pixels).bytes, bytes)).toBe(0)
    expect(readPicture(BLANK.bytes)).toMatchObject({ ok: false, error: { key: 'anytone/d878uvii:pictures.none' } })
    expect(readPicture(bytes.subarray(2)).ok).toBe(false)
  })
})
