import { describe, expect, it } from 'vitest'
import { readChannel, setChannelUsed } from '../codec/channel'
import { addEntry, clearTalkGroups, RADIO_ID_KIND, readEntries, readEntry, removeEntry, TALK_GROUP_KIND, writeEntry } from '../codec/entries'
import { bytesAt, patchImage, type D878Image } from '../codec/image'
import { clearZones, GROUP_KIND, readMembers, SCAN_KIND, writeMembers, ZONE_KIND } from '../codec/members'
import { orderRadioIds } from '../codec/radioIdOrder'
import { dropLost } from '../codec/references'
import { sampleBytes } from '../codec/sample.test-helper'
import { readNames, ZONES } from '../codec/tables'
import { d878uvii } from './model'

describe('the AT-D878UVII Plus in the editor', () => {
  const loaded = d878uvii.load('radio.bin', sampleBytes())
  if (!loaded.ok) throw new Error(loaded.error.key)
  const image = loaded.value
  const changedTabs = (next: D878Image) => d878uvii.panels.filter((p) => p.changed(image, next)).map((p) => p.id)
  const same = (next: D878Image) => next.bytes.every((byte, i) => byte === image.bytes[i])

  it('lists in one tab the channels that hold something, and the next free place', () => {
    const channels = d878uvii.channels(image)
    expect(channels.map((c) => c.slot)).toEqual([0, 1, 2, 200])
    expect(d878uvii.channels(d878uvii.setEnabled(image, 2, true)).map((c) => c.slot)).toEqual([0, 1, 2, 3, 200])
    expect(channels.filter((c) => c.used).map((c) => [d878uvii.slotLabel(c.slot), c.name, c.shift, c.squelch, c.mode, c.fixed])).toEqual([
      ['1', 'Analog', '− 0.600', 'TX 88.5 Hz', 'FM', true],
      ['2', 'Digital', '+ 5.000', 'CC1 TS2 Region', 'DMR', true],
      ['201', 'Far', '', 'RX D023I', 'NFM', true],
    ])
    expect(d878uvii.tabs(image)).toHaveLength(1)
  })

  it('has a tab for each kind of list, and only the one of a change is changed', () => {
    expect(d878uvii.panels.map((p) => p.id)).toEqual(['radio-ids', 'settings', 'contacts', 'lists', 'messages', 'hot-keys', 'encryption', 'aprs-filters', 'signalling', 'fm', 'roaming', 'zones'])
    expect(d878uvii.panels.slice(d878uvii.panelsBefore).map((p) => p.id)).toEqual(['zones'])
    expect(changedTabs(image)).toEqual([])
    const zones = writeMembers(image, ZONE_KIND, 1, [])
    expect(changedTabs(zones)).toEqual(['zones'])
    const groups = writeEntry(image, TALK_GROUP_KIND, { ...readEntry(image, TALK_GROUP_KIND, 0), name: 'Other' })
    expect(groups.ok && changedTabs(groups.value)).toEqual(['contacts'])
    expect(same(d878uvii.panels.at(-1)?.restore(zones, image) ?? zones)).toBe(true)
  })

  it('leaves no channel switched off in a zone put back as it was', () => {
    const zones = d878uvii.panels.at(-1)
    const off = d878uvii.setEnabled(writeMembers(image, ZONE_KIND, 0, [0, 1]), 200, false)
    expect(readMembers(zones?.restore(off, image) ?? off, ZONE_KIND, 0)).toEqual([0, 1])
  })

  it('moves the radio IDs with the channels that use them, and puts them back', () => {
    const ids = d878uvii.panels[0]
    const three = [1, 2].reduce((next, place) => addEntry(next, RADIO_ID_KIND, place, `ID ${place}`), image)
    const list = (next: D878Image) => readEntries(next, RADIO_ID_KIND).map((e) => e.name)
    const next = orderRadioIds(orderRadioIds(three, [1, 2, 0]), [1, 0, 2])
    expect(list(next)).toEqual(['ID 2', 'ID 1', 'N0CALL'])
    expect(readChannel(next, 1).radioId).toBe(2)
    // Its ID is the same one, so the channel did not change, and going back to it as loaded keeps the ID.
    expect([0, 1, 200].map((slot) => d878uvii.isChanged(image, next, slot))).toEqual([false, false, false])
    expect(readChannel(d878uvii.restoreChannel(next, image, 1), 1).radioId).toBe(2)
    expect(same(ids?.restore(next, image) ?? next)).toBe(true)
    // With a free place in between, the places in use stay the same.
    const gap = orderRadioIds(removeEntry(three, RADIO_ID_KIND, 1), [2, 0])
    expect(readEntries(gap, RADIO_ID_KIND).map((e) => [e.place, e.name])).toEqual([[0, 'ID 2'], [2, 'N0CALL']])
    expect(readChannel(gap, 1).radioId).toBe(2)
    expect(() => orderRadioIds(three, [0, 1])).toThrow(RangeError)
  })

  it('clears all channels, with what lists them, and nothing else', () => {
    // A VFO is kept: it follows the last channel.
    const vfo = patchImage(setChannelUsed(image, 2, true), [[0xfc0800, [1, 2, 3]]])
    const next = d878uvii.clearChannels?.clear(setChannelUsed(vfo, 2, false)) ?? image
    expect(d878uvii.channels(next).map((c) => [c.slot, c.used])).toEqual([[0, false]])
    expect([0, 1].map((zone) => readMembers(next, ZONE_KIND, zone))).toEqual([[], []])
    expect(readMembers(next, SCAN_KIND, 0)).toEqual([])
    expect([0, 1, 200].every((slot) => d878uvii.isChanged(image, next, slot))).toBe(true)
    expect([...bytesAt(next, 0xfc0800, 3)]).toEqual([1, 2, 3])
    // The channel of the startup too.
    expect(changedTabs(next)).toEqual(['settings', 'lists', 'zones'])
  })

  it('clears all zones but an empty one, and puts them back', () => {
    const next = clearZones(image, 'New 1')
    expect([...readNames(next, ZONES)]).toEqual([[0, 'New 1']])
    expect(readMembers(next, ZONE_KIND, 0)).toEqual([])
    // The channel selected in the second zone is forgotten too.
    expect([...bytesAt(next, 0x2500300, 4)]).toEqual([0, 0, 0, 0])
    // The settings held the channel of the startup.
    expect(changedTabs(next)).toEqual(['settings', 'zones'])
    const zones = d878uvii.panels.at(-1)?.restore(next, image) ?? next
    expect(same(d878uvii.panels[1]?.restore(zones, image) ?? zones)).toBe(true)
  })

  it('clears all talk groups but a new one, which the digital channels then use', () => {
    const cleared = clearTalkGroups(image, 'New 1')
    expect(same(d878uvii.panels[2]?.restore(cleared, image) ?? cleared)).toBe(true)
    const next = dropLost(cleared)
    expect(readEntries(next, TALK_GROUP_KIND)).toEqual([{ place: 0, name: 'New 1', dmrId: 1, typeCode: 1 }])
    // The order and the list by ID hold only the new one.
    expect([...bytesAt(next, 0x2600000, 20)]).toEqual([...new Array<number>(16).fill(0), 255, 255, 255, 255])
    expect([...bytesAt(next, 0x4800000, 12)]).toEqual([3, 0, 0, 0, 0, 0, 0, 0, 255, 255, 255, 255])
    expect(readChannel(next, 1).talkGroup).toBe(0)
    expect(readMembers(next, GROUP_KIND, 0)).toEqual([])
  })

  it('cannot write to the radio', () => {
    expect(d878uvii.cable.write).toBeUndefined()
  })
})
