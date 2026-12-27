import { describe, expect, it } from 'vitest'
import { restoreItems, CHANNEL_ITEMS, isChannelChanged, isPartChanged, KINDS, MESSAGE_ITEMS, orderItems, originOf, RADIO_ID_ITEMS, removeItems, restoreChannel, ROAMING_ZONE_ITEMS, rowItems, SCAN_ITEMS, TALK_GROUP_ITEMS, ZONE_ITEMS, type ItemKind } from './arrange'
import { readChannel, setChannelUsed } from './channel'
import { addEntry, RADIO_ID_KIND, readEntries, TALK_GROUP_KIND } from './entries'
import { bytesAt, loadImage, patchImage, type D878Image } from './image'
import { GROUP_KIND, HIDDEN_ZONES, readMembers, readScanOptions, SCAN_KIND, SELECTED_CHANNEL, writeMembers, ZONE_KIND } from './members'
import { addMessage, readMessage } from './messages'
import { channelsReferredTo, listsOf, referencesTo } from './references'
import * as tables from './rowTables'
import type { RowTable } from './rows'
import { sampleBytes } from './sample.test-helper'
import { addAt, CHANNELS, isUsed, readNames, ROAMING_CHANNELS, ROAMING_ZONES, RX_GROUPS, SCAN_LISTS, setUsed, TALK_GROUPS, usedPlaces, ZONES } from './tables'

const loaded = loadImage('radio.bin', sampleBytes())
if (!loaded.ok) throw new Error(loaded.error.key)
const at = (of: D878Image, address: number, length = 1) => [...bytesAt(of, address, length)]
const same = (a: D878Image, b: D878Image): boolean => Buffer.compare(a.bytes, b.bytes) === 0
const random = Uint8Array.from({ length: 32 }, (_, i) => i + 1)

/** The sample with at least 3 items of each kind, and with something that refers to each kind that can be referred to. */
const full = ((): D878Image => {
  let next = loaded.value
  for (const table of [SCAN_LISTS, RX_GROUPS, ROAMING_CHANNELS, ROAMING_ZONES, ZONES]) {
    for (const place of [2, 5]) next = addAt(next, table, place, `Item ${place}`)
  }
  for (const place of [2, 5]) next = addEntry(next, RADIO_ID_KIND, place, `ID ${place}`)
  next = addMessage(next, 3, 'Three')
  for (const table of Object.values(tables).filter((t): t is RowTable => typeof t === 'object' && 'cells' in t)) {
    for (let place = 0; table.used(next).length < 3 && table.add; place++) {
      if (!table.used(next).includes(place)) next = table.add(next, place, random.with(0, place))
    }
  }
  const channel = CHANNELS.record(200)
  return patchImage(next, [
    [CHANNELS.record(1) + tables.CHANNEL_KEYS.basic, [2]],
    [CHANNELS.record(1) + tables.CHANNEL_KEYS.aes, [2]],
    [CHANNELS.record(1) + tables.CHANNEL_KEYS.arc4, [1]],
    // DTMF code 2 on the channel, 2-tone code 3 and 5-tone code 2 on two quick calls, 5-tone code 3 on the alarm.
    [channel + 0x1a, [0x11]],
    [channel + 0x1f, [1]],
    [0x25c0000, [2, 2, 3, 1]],
    [0x24c1401, [2, 2]],
    // Hot key 3 sends quick message 4, and hot key 4 status message 2.
    [tables.hotKeyAt(2), [0, 0, 1, 3, 0xff, 0xff, 0xff, 0xff, 3]],
    [tables.hotKeyAt(3), [0, 0, 1, 5, 0xff, 0xff, 0xff, 0xff, 1]],
    [tables.gpsZoneAt(0), [2]],
  ])
})()

/** What an item is, whatever its place is. */
const itemOf = (image: D878Image, { parts, bits }: ItemKind, place: number): string =>
  JSON.stringify([parts?.(place).map(([address, length]) => at(image, address, length)), bits.map((b) => isUsed(image, b, place))])
/** Everything that refers to the items of a kind, each with the item that it names. */
const named = (image: D878Image, kind: ItemKind): string[] => [
  ...referencesTo(image, kind.id, kind.count).map(({ address, place }) => `${address} ${itemOf(image, kind, place)}`),
  ...listsOf(kind.id).flatMap((list) => usedPlaces(image, list.table).map((place) => `${list.table.id} ${place} ${readMembers(image, list, place).map((member) => itemOf(image, kind, member)).join()}`)),
]
const ALL = [...KINDS.values()]
const FREE = ALL.filter((kind) => kind.parts)
const byId = (kinds: ItemKind[]) => kinds.map((kind) => [kind.id, kind] as const)

describe('moving items', () => {
  it('is for every kind but the ones that the radio fixes', () => {
    expect(ALL.filter((kind) => !kind.parts).map((kind) => kind.id)).toEqual(['aesKeys', 'arc4Keys', 'hotKeys', 'quickCalls', 'fiveToneOwn'])
    expect(() => orderItems(full, rowItems(tables.AES_KEYS), [0, 1], [1, 0])).toThrow(RangeError)
    expect(() => orderItems(full, ZONE_ITEMS, [0, 1], [0, 0])).toThrow(RangeError)
  })

  it.each(byId(FREE))('%s: whatever refers to one still names the same one', (_, kind) => {
    const places = kind.used(full)
    expect(places.length).toBeGreaterThan(2)
    const from = [...places.slice(1), places[0] ?? 0]
    const next = orderItems(full, kind, places, from)
    expect(kind.used(next)).toEqual(places)
    expect(places.map((place) => itemOf(next, kind, place))).toEqual(from.map((place) => itemOf(full, kind, place)))
    expect(named(next, kind)).toEqual(named(full, kind))
    // Moved back, nothing is different; and the same by reverting.
    expect(same(orderItems(next, kind, places, [places.at(-1) ?? 0, ...places.slice(0, -1)]), full)).toBe(true)
    // Some new items are all alike.
    expect(isPartChanged(full, next, kind.areas)).toBe(!same(next, full))
    expect(same(restoreItems(next, full, [kind]), full)).toBe(true)
    // To what refers to them it is no change.
    for (const other of ALL.filter((k) => k !== kind)) expect(isPartChanged(full, next, other.areas), other.id).toBe(false)
  })

  it('changes the bytes that name the item', () => {
    const channels = orderItems(full, CHANNEL_ITEMS, [0, 1, 200], [200, 0, 1])
    expect(readMembers(channels, ZONE_KIND, 0)).toEqual([1, 200, 0])
    expect(readMembers(channels, SCAN_KIND, 0)).toEqual([1, 200])
    expect(readScanOptions(channels, 0)).toMatchObject({ first: SELECTED_CHANNEL, second: 200 })
    // The two alarms.
    expect([at(channels, 0x24c1406, 2), at(channels, 0x24c140e, 2)]).toEqual([[1, 0], [1, 0]])
    // The same position is selected in the zone, and at startup.
    expect(at(channels, 0x2500300, 4)).toEqual(at(full, 0x2500300, 4))
    // The second part of a channel goes with it.
    const second = patchImage(full, [[CHANNELS.record(200) + 0x2000, [7]]])
    expect(at(orderItems(second, CHANNEL_ITEMS, [0, 1, 200], [200, 0, 1]), CHANNELS.record(0) + 0x2000)).toEqual([7])

    const groups = orderItems(full, TALK_GROUP_ITEMS, [0, 1, 2], [2, 0, 1])
    expect(readChannel(groups, 1).talkGroup).toBe(2)
    expect(readMembers(groups, GROUP_KIND, 0)).toEqual([2])
    // A VFO and a hot key.
    expect([at(groups, 0xfc0814), at(groups, tables.hotKeyAt(1) + 4, 4)]).toEqual([[2], [0, 0, 0, 0]])
    expect(at(groups, 0x2600000, 12).filter((_, i) => i % 4 === 0)).toEqual([0, 1, 2])
    expect([0, 1, 2].map((i) => at(groups, 0x4800004 + i * 8)[0])).toEqual([1, 0, 2])

    const zones = orderItems(setUsed(full, HIDDEN_ZONES, 1, true), ZONE_ITEMS, [0, 1, 2, 5], [1, 0, 2, 5])
    expect(usedPlaces(zones, HIDDEN_ZONES)).toEqual([0])
    const keys = orderItems(full, rowItems(tables.BASIC_KEYS), [0, 1, 2], [1, 2, 0])
    expect(at(keys, CHANNELS.record(1) + 0x3a)).toEqual([1])
    const messages = orderItems(full, MESSAGE_ITEMS, [0, 3, 8], [3, 0, 8])
    expect([readMessage(messages, 0), at(messages, tables.hotKeyAt(2) + 8)[0]]).toEqual(['Three', 0])
  })

  it('leaves out what a list holds after a gap, which stays where it is', () => {
    const gap = patchImage(full, [[ZONES.record(1) + 4, [1, 0]]])
    const next = orderItems(gap, CHANNEL_ITEMS, [0, 1, 200], [1, 0, 200])
    expect(at(next, ZONES.record(1) + 4, 2)).toEqual([0, 0])
  })
})

describe('removing items', () => {
  it.each(byId(ALL.filter((kind) => !['hotKeys', 'quickCalls', 'fiveToneOwn'].includes(kind.id))))('%s: nothing refers to a place left empty', (_, kind) => {
    const places = kind.used(full)
    for (const gone of [[places[1] ?? 0], places.slice(0, 2), places]) {
      const next = removeItems(full, kind, gone, 'New 1')
      const left = kind.used(next)
      expect(left).toEqual(gone === places ? (kind.first ? [0] : []) : places.filter((place) => !gone.includes(place)))
      // An alarm has no code for "no channel": it keeps naming the first place.
      const found = referencesTo(next, kind.id, kind.count).filter(({ address }) => left.length > 0 || kind !== CHANNEL_ITEMS || (address !== 0x24c1406 && address !== 0x24c140e))
      for (const { place, address } of found) {
        if (left.length > 0 || kind !== ROAMING_ZONE_ITEMS) expect(left, `${kind.id} at ${address.toString(16)}`).toContain(place)
      }
      for (const list of listsOf(kind.id)) {
        for (const place of usedPlaces(next, list.table)) expect(readMembers(next, list, place).every((member) => left.includes(member))).toBe(true)
      }
      // Its own table goes back as it was.
      expect(isPartChanged(full, restoreItems(next, full, [kind]), kind.areas)).toBe(false)
    }
  })

  it('keeps the others, and the channel selected in a zone', () => {
    const next = removeItems(full, CHANNEL_ITEMS, [0])
    expect(readMembers(next, ZONE_KIND, 0)).toEqual([1, 200])
    // Position 2 was selected: the same channel is in position 1.
    expect([at(full, 0x2500300)[0], at(next, 0x2500300)[0]]).toEqual([2, 1])
    expect(readScanOptions(removeItems(full, CHANNEL_ITEMS, [1]), 0)).toMatchObject({ first: SELECTED_CHANNEL, second: null })
    const groups = removeItems(full, TALK_GROUP_ITEMS, [1])
    expect([readChannel(groups, 1).talkGroup, at(groups, 0xfc0814)[0], readMembers(groups, GROUP_KIND, 0)]).toEqual([0, 0, []])
    expect(readChannel(removeItems(full, SCAN_ITEMS, [0]), 0).scanList).toBeNull()
    // A code that is gone leaves no signalling.
    expect(at(removeItems(full, rowItems(tables.DTMF_CODES), [1]), CHANNELS.record(200) + 0x1a)).toEqual([0x01])
    expect(at(removeItems(full, rowItems(tables.FIVE_TONE_CODES), [1, 2]), 0x24c1401, 2)).toEqual([0, 0])
  })
})

describe('what was loaded', () => {
  it('is put back with the items where they are now', () => {
    const ids = orderItems(full, RADIO_ID_ITEMS, [0, 2, 5], [2, 5, 0])
    expect(readEntries(ids, RADIO_ID_KIND).map((e) => e.name)).toEqual(['ID 2', 'ID 5', 'N0CALL'])
    expect(readChannel(ids, 1).radioId).toBe(5)
    expect([0, 1, 200].map((place) => isChannelChanged(full, ids, place))).toEqual([false, false, false])
    expect(readChannel(restoreChannel(ids, full, 1), 1).radioId).toBe(5)

    const channels = orderItems(full, CHANNEL_ITEMS, [0, 1, 200], [200, 0, 1])
    const emptied = writeMembers(channels, ZONE_KIND, 0, [])
    expect(readMembers(restoreItems(emptied, full, [ZONE_ITEMS]), ZONE_KIND, 0)).toEqual([1, 200, 0])
    // One that was removed is left out, also when another took its place.
    const replaced = setChannelUsed(removeItems(channels, CHANNEL_ITEMS, [1]), 1, true)
    expect(originOf(replaced, CHANNEL_ITEMS, 1)).toBe(-1)
    expect(readMembers(restoreItems(replaced, full, [ZONE_ITEMS]), ZONE_KIND, 0)).toEqual([200, 0])
    // The channels put back are not the new ones, which leave the zones.
    const listed = writeMembers(replaced, ZONE_KIND, 1, [1])
    expect(readMembers(restoreItems(listed, full, [CHANNEL_ITEMS]), ZONE_KIND, 1)).toEqual([])
  })

  it('is also a single channel', () => {
    const moved = orderItems(full, CHANNEL_ITEMS, [0, 1, 200], [1, 0, 200])
    expect([0, 1, 200].map((place) => isChannelChanged(full, moved, place))).toEqual([true, true, false])
    const renamed = patchImage(moved, [[CHANNELS.name(0), [65, 0]]])
    expect(same(restoreChannel(renamed, full, 0), moved)).toBe(true)
    const removed = removeItems(full, CHANNEL_ITEMS, [1])
    expect(isChannelChanged(full, removed, 1)).toBe(true)
    expect(readChannel(restoreChannel(removed, full, 1), 1)).toEqual(readChannel(full, 1))
    const added = writeMembers(setChannelUsed(full, 7, true), ZONE_KIND, 1, [7])
    expect(readMembers(restoreChannel(added, full, 7), ZONE_KIND, 1)).toEqual([])
    expect(isUsed(restoreChannel(added, full, 7), CHANNELS, 7)).toBe(false)
  })

  it('has the channels that cannot be switched off', () => {
    expect(channelsReferredTo(full)).toEqual(new Set([0, 1, 200]))
    expect(readNames(full, TALK_GROUPS).size).toBe(readEntries(full, TALK_GROUP_KIND).length)
  })
})
