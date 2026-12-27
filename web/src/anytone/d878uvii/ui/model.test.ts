import { describe, expect, it } from 'vitest'
import { readChannel, setChannelUsed } from '../codec/channel'
import { removeItems, TALK_GROUP_ITEMS, ZONE_ITEMS } from '../codec/arrange'
import { readEntries, readEntry, TALK_GROUP_KIND, writeEntry } from '../codec/entries'
import { bytesAt, patchImage, type D878Image } from '../codec/image'
import { GROUP_KIND, readMembers, SCAN_KIND, writeMembers, ZONE_KIND } from '../codec/members'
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

  it('puts everything back, tab by tab, after everything was deleted', () => {
    let next = d878uvii.arrange?.remove(image, [0, 1, 200]) ?? image
    for (const kind of [ZONE_ITEMS, TALK_GROUP_ITEMS]) next = removeItems(next, kind, kind.used(next), 'New 1')
    expect(d878uvii.setEnabled(image, 0, false)).toBe(image)
    // What others refer to goes first.
    next = d878uvii.panels.find((p) => p.id === 'contacts')?.restore(next, image) ?? next
    next = d878uvii.arrange?.restore(next, image, [0, 1, 200]) ?? next
    // The settings name a zone, and the zones are the last tab: once they are back the settings can be put back too.
    for (const { restore } of [...d878uvii.panels, ...d878uvii.panels]) next = restore(next, image)
    // Only a VFO is left with the first talk group.
    expect(next.bytes.reduce((n, byte, i) => n + (byte === image.bytes[i] ? 0 : 1), 0)).toBe(1)
    expect(next.origins).toBeUndefined()
  })

  it('clears all channels, with what lists them, and nothing else', () => {
    // A VFO is kept: it follows the last channel.
    const vfo = patchImage(setChannelUsed(image, 2, true), [[0xfc0800, [1, 2, 3]]])
    const next = d878uvii.arrange?.remove(setChannelUsed(vfo, 2, false), [0, 1, 2, 200]) ?? image
    expect(d878uvii.channels(next).map((c) => [c.slot, c.used])).toEqual([[0, false]])
    expect([0, 1].map((zone) => readMembers(next, ZONE_KIND, zone))).toEqual([[], []])
    expect(readMembers(next, SCAN_KIND, 0)).toEqual([])
    expect([0, 1, 200].every((slot) => d878uvii.isChanged(image, next, slot))).toBe(true)
    expect([...bytesAt(next, 0xfc0800, 3)]).toEqual([1, 2, 3])
    // What named them is not a change of its own, until they are back.
    expect(changedTabs(next)).toEqual([])
    expect(changedTabs(d878uvii.arrange?.restore(next, image, [0, 1, 2, 200]) ?? next)).toEqual(['settings', 'lists', 'zones'])
  })

  it('clears all zones but an empty one, and puts them back', () => {
    const next = removeItems(image, ZONE_ITEMS, [0, 1], 'New 1')
    expect([...readNames(next, ZONES)]).toEqual([[0, 'New 1']])
    expect(readMembers(next, ZONE_KIND, 0)).toEqual([])
    // The channel selected in the second zone is forgotten too.
    expect([...bytesAt(next, 0x2500300, 4)]).toEqual([0, 0, 0, 0])
    expect(changedTabs(next)).toEqual(['zones'])
    const zones = d878uvii.panels.at(-1)?.restore(next, image) ?? next
    expect(same(d878uvii.panels[1]?.restore(zones, image) ?? zones)).toBe(true)
  })

  it('clears all talk groups but a new one, which the digital channels then use', () => {
    const next = removeItems(image, TALK_GROUP_ITEMS, [0, 1, 2], 'New 1')
    expect(readEntries(next, TALK_GROUP_KIND)).toEqual([{ place: 0, name: 'New 1', dmrId: 1, typeCode: 1 }])
    // The order and the list by ID hold only the new one.
    expect([...bytesAt(next, 0x2600000, 20)]).toEqual([...new Array<number>(16).fill(0), 255, 255, 255, 255])
    expect([...bytesAt(next, 0x4800000, 12)]).toEqual([3, 0, 0, 0, 0, 0, 0, 0, 255, 255, 255, 255])
    expect(readChannel(next, 1).talkGroup).toBe(0)
    expect(readMembers(next, GROUP_KIND, 0)).toEqual([])
  })

  it('saves and opens both kinds of file, by their content', () => {
    const [bin, rdt] = d878uvii.saveFormats.map((format) => format.file({ ...image, fileName: 'a.rdt' }))
    expect([bin?.name, rdt?.name]).toEqual(['a.bin', 'a.rdt'])
    for (const file of [bin, rdt]) {
      const opened = d878uvii.load('other', file?.bytes ?? new Uint8Array())
      expect(opened.ok && [...readNames(opened.value, ZONES)]).toEqual([...readNames(image, ZONES)])
    }
  })

  it('says why a memory cannot be written', () => {
    expect(d878uvii.cable.writeBlocked(image)).toBeNull()
    expect(d878uvii.cable.writeBlocked(d878uvii.arrange?.remove(image, [0, 1, 200]) ?? image)).not.toBeNull()
  })
})
