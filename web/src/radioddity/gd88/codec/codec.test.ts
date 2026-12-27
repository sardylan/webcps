import { describe, expect, it } from 'vitest'
import type { Result } from '../../../codec/result'
import { isChanged, readChannel, readChannels, restoreChannel, validateChannel, writeChannel, type Channel } from './channel'
import { MAX_DMR_ID } from '../../../codec/radioIds'
import { readContact, readContacts, writeContact } from './contact'
import { loadImage, zonesOffset, type Gd88Image } from './image'
import { readListNames, RX_GROUPS, SCAN_LISTS } from './lists'
import { sampleBytes } from './sample.test-helper'
import { DCS, TONES_HZ } from './tables'
import { readZones, renameZone } from './zone'

const value = <T>(r: Result<T>): T => {
  if (!r.ok) throw new Error(r.error.key)
  return r.value
}
const image = value(loadImage('radio.bin', sampleBytes()))
const errorOf = (r: Result<unknown>): string | null => (r.ok ? null : r.error.key)
/** Offsets where two images differ. */
const diff = (a: Gd88Image, b: Gd88Image): number[] => [...a.bytes.keys()].filter((i) => a.bytes[i] !== b.bytes[i])
const change = (zone: number, index: number, edit: Partial<Channel>): Result<Gd88Image> =>
  writeChannel(image, zone, index, { ...readChannel(image, zone, index), ...edit })

describe('loadImage', () => {
  it('refuses another radio, a part of an image, and lists that do not fit together', () => {
    const broken = (offset: number, byte: number) => {
      const bytes = sampleBytes()
      bytes[offset] = byte
      return errorOf(loadImage('x.bin', bytes))
    }
    expect(broken(0x30, 0)).toBe('radioddity/gd88:error.notImage')
    expect(errorOf(loadImage('x.bin', sampleBytes().slice(0, -1)))).toBe('radioddity/gd88:error.notImage')
    expect(errorOf(loadImage('x.bin', sampleBytes().slice(0, 55 * 2_048)))).toBe('radioddity/gd88:error.damaged')
    expect(broken(0x138f, 200)).toBe('radioddity/gd88:error.damaged')
    expect(broken(0x1391, 4)).toBe('radioddity/gd88:error.damaged')
    expect(broken(0x1b800 + 0x0d, 4)).toBe('radioddity/gd88:error.damaged')
  })

  it('finds the zones at the start of a page, whatever the number of contacts', () => {
    const start = (contacts: number) => {
      const bytes = sampleBytes()
      bytes.set([contacts & 0xff, contacts >> 8], 0x1393)
      return zonesOffset({ fileName: '', bytes })
    }
    expect([0, 1, 64, 65, 192, 193].map(start)).toEqual([0x1b800, 0x1b800, 0x1b800, 0x1c000, 0x1c000, 0x1c800])
  })
})

describe('contacts and zones', () => {
  it('are read', () => {
    expect(readContacts(image)).toEqual([
      { id: 1, typeCode: 4, name: 'Local', dmrId: 9 },
      { id: 2, typeCode: 5, name: 'N0CALL', dmrId: 1234567 },
      { id: 3, typeCode: 6, name: 'All', dmrId: MAX_DMR_ID },
    ])
    expect(readZones(image)).toEqual([
      { index: 0, name: 'Home', channelCount: 2 },
      { index: 1, name: 'Away', channelCount: 1 },
    ])
  })

  it('change alone', () => {
    const contact = { id: 2, typeCode: 4, name: 'Region', dmrId: 222 }
    const changed = value(writeContact(image, contact))
    expect(readContact(changed, 2)).toEqual(contact)
    expect(diff(image, changed).every((i) => i >= 0x1b410 && i < 0x1b420)).toBe(true)
    const renamed = value(renameZone(image, 1, 'Travel'))
    expect(readZones(renamed).map((z) => z.name)).toEqual(['Home', 'Travel'])
    expect(diff(image, renamed).every((i) => i >= 0x1b823 && i < 0x1b82d)).toBe(true)
  })

  it('refuse what the radio cannot hold', () => {
    const contact = readContact(image, 1)
    expect(errorOf(writeContact(image, { ...contact, dmrId: 0 }))).toBe('error.range')
    expect(errorOf(writeContact(image, { ...contact, dmrId: MAX_DMR_ID + 1 }))).toBe('error.range')
    expect(errorOf(writeContact(image, { ...contact, typeCode: 9 }))).toBe('error.option')
    expect(errorOf(renameZone(image, 0, 'Eleven char'))).toBe('error.nameLength')
    expect(errorOf(renameZone(image, 0, 'Città'))).toBe('error.nameCharacter')
    expect(() => writeContact(image, { ...contact, id: 4 })).toThrow(RangeError)
  })
})

describe('channels', () => {
  it('are read from their zone', () => {
    expect(readChannels(image, 0)).toEqual([
      {
        name: 'Analog', rxHz: 145_600_000, txHz: 145_000_000, type: 'analog', highPower: true, wide: false, rxOnly: false,
        rxTone: { kind: 'ctcss', index: 9 }, txTone: { kind: 'ctcss', index: 9 }, rxSlot: 1, txSlot: 1, doubleSlot: true,
        rxColorCode: 1, txColorCode: 1, txPolicyCode: 0, contactId: 0, rxGroup: 0, scanList: 0,
      },
      {
        name: 'Digital', rxHz: 430_100_000, txHz: 435_100_000, type: 'digital', highPower: true, wide: false, rxOnly: false,
        rxTone: { kind: 'off', index: 0 }, txTone: { kind: 'off', index: 0 }, rxSlot: 2, txSlot: 2, doubleSlot: true,
        rxColorCode: 1, txColorCode: 1, txPolicyCode: 0, contactId: 1, rxGroup: 2, scanList: 0,
      },
    ])
    expect(readChannels(image, 1).map((c) => [c.name, c.doubleSlot, c.contactId])).toEqual([['Full name!', false, 2]])
    expect([TONES_HZ[9], TONES_HZ.length, DCS[0], DCS.length]).toEqual([88.5, 51, '017', 108])
  })

  it('name their RX group and scan list by number', () => {
    expect([...readListNames(image, RX_GROUPS), ...readListNames(image, SCAN_LISTS)]).toEqual([[2, 'Group two'], [1, 'Scan one']])
  })

  it('are told apart from the loaded ones, and put back', () => {
    const changed = value(change(0, 1, { name: 'Other' }))
    expect([isChanged(image, changed, 0, 0), isChanged(image, changed, 0, 1)]).toEqual([false, true])
    expect(diff(image, restoreChannel(changed, image, 0, 1))).toEqual([])
  })

  it('come back the same when nothing is changed', () => {
    for (const [zone, index] of [[0, 0], [0, 1], [1, 0]] as const) {
      expect(diff(image, value(change(zone, index, {})))).toEqual([])
    }
  })

  it('write every field, and keep the bits not edited', () => {
    const edit: Channel = {
      name: 'New', rxHz: 433_012_500, txHz: 434_612_500, type: 'bothTxDigital', highPower: false, wide: true, rxOnly: true,
      rxTone: { kind: 'dcsInverted', index: 107 }, txTone: { kind: 'dcs', index: 0 }, rxSlot: 2, txSlot: 2, doubleSlot: false,
      rxColorCode: 15, txColorCode: 14, txPolicyCode: 3, contactId: 3, rxGroup: 250, scanList: 249,
    }
    const changed = value(writeChannel(image, 0, 0, edit))
    expect(readChannel(changed, 0, 0)).toEqual(edit)
    expect(diff(image, changed).every((i) => i >= 0x1b840 && i < 0x1b860)).toBe(true)
    const record = [...changed.bytes.subarray(0x1b840, 0x1b860)]
    // The number, the alarm bit, the relay and the APRS channel.
    expect([record[0], (record[0x14] ?? 0) & 0x08, (record[0x19] ?? 0) & 0xc0, (record[0x1f] ?? 0) & 0xf0]).toEqual([1, 0x08, 0xc0, 0x90])
    expect((record[0x1d] ?? 0) & 0x05).toBe(0)
  })

  it('refuse what the radio cannot hold, but keep what is already stored', () => {
    const errors = (edit: Partial<Channel>) => {
      const stored = readChannel(image, 0, 0)
      return Object.keys(validateChannel(image, { ...stored, ...edit }, stored))
    }
    expect(errors({ rxHz: 100_000_000, txHz: 145.5 })).toEqual(['rxHz', 'txHz'])
    expect(errors({ rxTone: { kind: 'ctcss', index: 51 }, txTone: { kind: 'dcs', index: 108 } })).toEqual(['rxTone', 'txTone'])
    expect(errors({ contactId: 4, rxGroup: 251, rxColorCode: 16, txSlot: 3, txPolicyCode: 1 })).toEqual(['txSlot', 'rxColorCode', 'contactId', 'rxGroup', 'txPolicyCode'])
    expect(change(0, 0, { contactId: 4 }).ok).toBe(false)
    const odd = { ...image, bytes: image.bytes.slice() }
    odd.bytes.set([0, 0, 0, 0], 0x1b840 + 0x0c)
    expect(diff(odd, value(writeChannel(odd, 0, 0, readChannel(odd, 0, 0))))).toEqual([])
    expect(() => readChannel(image, 1, 1)).toThrow(RangeError)
  })
})
