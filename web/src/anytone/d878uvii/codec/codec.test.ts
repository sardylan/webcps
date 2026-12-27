import { describe, expect, it } from 'vitest'
import { isChanged, readChannel, restoreChannel, setChannelUsed, writeChannel, type Channel } from './channel'
import { addEntry, readEntries, removeEntry, TALK_GROUP_KIND, writeEntry } from './entries'
import { bytesAt, copyAreas, FILE_LENGTH, loadImage, type D878Image } from './image'
import { GROUP_KIND, readMembers, readScanOptions, SCAN_KIND, SELECTED_CHANNEL, writeMembers, writeScanOptions, ZONE_KIND } from './members'
import { dropLost, referredTo } from './references'
import { sampleBytes } from './sample.test-helper'
import { CURRENT_CHANNEL } from './settings'
import { addAt, CHANNELS, freePlace, isUsed, readNames, removeAt, rename, RX_GROUPS, SCAN_LISTS, TALK_GROUPS, usedPlaces, ZONES } from './tables'
import { MAX_DMR_ID } from '../../../codec/radioIds'
import type { Result } from '../../../codec/result'

const must = <T>(result: Result<T>): T => {
  if (!result.ok) throw new Error(result.error.key)
  return result.value
}
const image = must(loadImage('radio.bin', sampleBytes()))
/** Comparing nine million bytes with toEqual is slow. */
const same = (a: D878Image, b: D878Image): boolean => a.bytes.length === b.bytes.length && a.bytes.every((byte, i) => byte === b.bytes[i])
const differences = (a: D878Image, b: D878Image): number => a.bytes.reduce((n, byte, i) => n + (byte === b.bytes[i] ? 0 : 1), 0)
const change = (place: number, values: Partial<Channel>) => writeChannel(image, place, { ...readChannel(image, place), ...values })

describe('the file', () => {
  it('is refused when it is another one, of another radio, or cut', () => {
    expect(loadImage('a', new Uint8Array(100))).toMatchObject({ ok: false, error: { key: 'anytone/d878uvii:error.notImage' } })
    const other = sampleBytes()
    other[23] = 0
    expect(loadImage('a', other).ok).toBe(false)
    expect(loadImage('a', sampleBytes().subarray(0, FILE_LENGTH - 1))).toMatchObject({ ok: false, error: { key: 'anytone/d878uvii:error.damaged' } })
  })
})

describe('channels', () => {
  it('are read, also in the second bank', () => {
    expect(usedPlaces(image, CHANNELS)).toEqual([0, 1, 200])
    expect(readChannel(image, 0)).toEqual({
      name: 'Analog', rxHz: 145_600_000, txHz: 145_000_000, type: 'analog', powerCode: 2, wide: true, rxOnly: false,
      rxTone: { kind: 'off', code: 0 }, txTone: { kind: 'ctcss', code: 9 }, customToneHz: 251.1, squelchCode: 1, txPolicyCode: 1,
      colorCode: 0, timeSlot: 1, talkGroup: 0, radioId: 0, scanList: 0, rxGroup: null,
    })
    expect(readChannel(image, 1)).toMatchObject({ txHz: 435_100_000, type: 'digital', powerCode: 3, talkGroup: 1, timeSlot: 2, colorCode: 1, scanList: null, rxGroup: 0 })
    expect(readChannel(image, 200)).toMatchObject({ name: 'Far', rxHz: 433_000_000, txHz: 433_000_000, rxTone: { kind: 'dcsInverted', code: 0o23 } })
  })

  it('are written as read, byte by byte', () => {
    for (const place of usedPlaces(image, CHANNELS)) {
      expect(same(must(change(place, {})), image)).toBe(true)
    }
  })

  it('change only in what is edited', () => {
    const edited: Partial<Channel> = {
      name: 'New', rxHz: 433_012_500, txHz: 431_412_500, type: 'digital', powerCode: 0, wide: false, rxOnly: true, rxTone: { kind: 'ctcss', code: 1 },
      txTone: { kind: 'dcs', code: 0o754 }, squelchCode: 0, txPolicyCode: 2, colorCode: 15, timeSlot: 2, talkGroup: 2, scanList: null, rxGroup: 0,
    }
    const next = must(change(0, edited))
    expect(readChannel(next, 0)).toEqual({ ...readChannel(image, 0), ...edited })
    // The 2-tone signalling, not known by the page, stays.
    expect(bytesAt(next, 0x80001a, 1)[0]).toBe(0x22)
    expect(isChanged(image, next, 0)).toBe(true)
    expect(isChanged(image, next, 1)).toBe(false)
    expect(same(restoreChannel(next, image, 0), image)).toBe(true)
    // SMS confirmation, beside the time slot.
    expect(bytesAt(must(change(1, { timeSlot: 1 })), 0x800061, 1)[0]).toBe(0x02)
  })

  it('refuse what the radio cannot hold', () => {
    const wrong: Partial<Channel>[] = [
      { rxHz: 200_000_000 }, { rxHz: 145_600_005 }, { txHz: Number.NaN }, { name: 'Perché' }, { name: '' }, { name: 'x'.repeat(17) },
      { colorCode: 16 }, { talkGroup: 3 }, { scanList: 1 }, { rxGroup: 5 }, { rxTone: { kind: 'dcs', code: 1 } }, { txTone: { kind: 'ctcss', code: 52 } },
    ]
    for (const values of wrong) {
      expect(change(0, values).ok, JSON.stringify(values)).toBe(false)
    }
  })

  it('are switched off and on keeping their data, and new ones have some to start from', () => {
    const off = setChannelUsed(image, 200, false)
    expect(isUsed(off, CHANNELS, 200)).toBe(false)
    expect(same(setChannelUsed(off, 200, true), image)).toBe(true)
    const on = setChannelUsed(image, 3_999, true)
    expect(readChannel(on, 3_999)).toMatchObject({ name: 'Channel 4000', rxHz: 145_500_000, txHz: 145_500_000, type: 'analog', scanList: null, rxGroup: null })
    expect(isChanged(image, on, 3_999)).toBe(true)
    expect(same(restoreChannel(on, image, 3_999), image)).toBe(true)
  })
})

describe('zones, scan lists and receive groups', () => {
  it('are read', () => {
    expect([...readNames(image, ZONES)]).toEqual([[0, 'Home'], [1, 'Away']])
    expect(readMembers(image, ZONE_KIND, 0)).toEqual([0, 1, 200])
    expect([...readNames(image, SCAN_LISTS)]).toEqual([[0, 'Scan one']])
    expect(readMembers(image, SCAN_KIND, 0)).toEqual([0, 1])
    expect(readScanOptions(image, 0)).toEqual({ priorityCode: 1, first: SELECTED_CHANNEL, second: 1, revertCode: 2 })
    expect([...readNames(image, RX_GROUPS)]).toEqual([[0, 'Group one']])
    expect(readMembers(image, GROUP_KIND, 0)).toEqual([1])
  })

  it('keep the selected channel of a zone when its channels move', () => {
    const selected = (next: D878Image) => bytesAt(next, 0x2500300, 1)[0]
    expect(selected(writeMembers(image, ZONE_KIND, 0, [200, 0, 1]))).toBe(0)
    expect(selected(writeMembers(image, ZONE_KIND, 0, [1, 200]))).toBe(1)
    expect(selected(writeMembers(image, ZONE_KIND, 0, [0, 1]))).toBe(0)
    expect(same(writeMembers(image, ZONE_KIND, 0, [0, 1, 200]), image)).toBe(true)
  })

  it('are renamed, added, removed and put back', () => {
    for (const kind of [ZONE_KIND, SCAN_KIND, GROUP_KIND]) {
      const place = freePlace(image, kind.table) ?? -1
      const added = writeMembers(must(rename(addAt(image, kind.table, place, 'x'), kind.table, place, 'Added')), kind, place, [1])
      expect(readNames(added, kind.table).get(place)).toBe('Added')
      expect(readMembers(added, kind, place)).toEqual([1])
      expect(readMembers(removeAt(added, kind.table, place), kind, place)).toEqual([])
      expect(isUsed(removeAt(added, kind.table, place), kind.table, place)).toBe(false)
      expect(same(copyAreas(added, image, kind.areas), image)).toBe(true)
    }
  })

  it('keep the times of a scan list', () => {
    const options = { priorityCode: 3, first: null, second: 200, revertCode: 0 }
    const next = writeScanOptions(image, 0, options)
    expect(readScanOptions(next, 0)).toEqual(options)
    expect([...bytesAt(next, 0x1080006, 8)]).toEqual([15, 0, 25, 0, 29, 0, 29, 0])
    expect(same(writeScanOptions(image, 0, readScanOptions(image, 0)), image)).toBe(true)
  })
})

describe('talk groups', () => {
  const orderOf = (next: D878Image) => [...bytesAt(next, 0x2600000, 36)].filter((_, i) => i % 4 === 0)
  const byId = (next: D878Image, count: number) => Array.from({ length: count }, (_, i) => bytesAt(next, 0x4800000 + i * 8 + 4, 1)[0])

  it('are read, and written as read', () => {
    const entries = readEntries(image, TALK_GROUP_KIND)
    expect(entries.map((e) => [e.name, e.dmrId, e.typeCode])).toEqual([['Local', 9, 1], ['Region', 2220, 1], ['N0CALL', 100, 0]])
    for (const entry of entries) {
      expect(same(must(writeEntry(image, TALK_GROUP_KIND, entry)), image)).toBe(true)
    }
  })

  it('are listed again when an ID changes, in the same way as the radio', () => {
    const [local] = readEntries(image, TALK_GROUP_KIND)
    if (!local) throw new Error('no talk group')
    const next = must(writeEntry(image, TALK_GROUP_KIND, { ...local, dmrId: MAX_DMR_ID }))
    expect(byId(next, 3)).toEqual([2, 1, 0])
    expect(orderOf(next)).toEqual([0, 1, 2, 2, 255, 255, 255, 255, 255])
    expect(same(must(writeEntry(next, TALK_GROUP_KIND, local)), image)).toBe(true)
    expect(writeEntry(image, TALK_GROUP_KIND, { ...local, dmrId: 0 }).ok).toBe(false)
    expect(writeEntry(image, TALK_GROUP_KIND, { ...local, dmrId: MAX_DMR_ID + 1 }).ok).toBe(false)
  })

  it('are added and removed', () => {
    const place = freePlace(image, TALK_GROUPS) ?? -1
    expect(place).toBe(3)
    const added = addEntry(image, TALK_GROUP_KIND, place, 'Added')
    expect(orderOf(added)).toEqual([0, 1, 2, 3, 255, 255, 255, 255, 255])
    expect(byId(added, 5)).toEqual([3, 0, 2, 1, 255])
    expect(same(removeEntry(added, TALK_GROUP_KIND, place), image)).toBe(true)
  })
})

describe('references', () => {
  it('tell what cannot be removed', () => {
    // The second one is of a hot key.
    expect([...referredTo(image, TALK_GROUPS)]).toEqual([1, 2])
    expect(referredTo(image, CHANNELS)).toEqual(new Set([0, 1, 200, CURRENT_CHANNEL, SELECTED_CHANNEL]))
    expect(referredTo(image, SCAN_LISTS).has(0)).toBe(true)
    expect(referredTo(image, ZONES).size).toBe(0)
  })

  it('are dropped when lost, and otherwise left as they are', () => {
    expect(differences(dropLost(image), image)).toBe(0)
    let next = setChannelUsed(image, 1, false)
    next = removeAt(removeAt(next, SCAN_LISTS, 0), TALK_GROUPS, 1)
    next = dropLost(next)
    expect(readMembers(next, ZONE_KIND, 0)).toEqual([0, 200])
    expect(readMembers(next, GROUP_KIND, 0)).toEqual([])
    expect(readChannel(next, 0).scanList).toBeNull()
    const lost = dropLost(removeAt(image, TALK_GROUPS, 1))
    expect(readChannel(lost, 1).talkGroup).toBe(0)
    expect(readScanOptions(dropLost(setChannelUsed(image, 1, false)), 0)).toMatchObject({ first: SELECTED_CHANNEL, second: null })
  })
})
