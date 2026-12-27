import { describe, expect, it } from 'vitest'
import { addChannel, addZone, arrangeChannels, arrangeZones, channelsChanged, clearChannels, clearZones, MAX_CHANNELS, renumbered, restoreZoneChannels, restoreZones, zonesChanged } from './arrange'
import { isChanged, readChannel, readChannels, restoreChannel, writeChannel } from './channel'
import { loadImage, type Gd88Image } from './image'
import { CURRENT_CHANNEL, listsChanged, readList, SCAN_LISTS, writeList } from './lists'
import { sampleBytes } from './sample.test-helper'
import { readSettings, saveSettings, settingsChanged } from './settings'
import { readZones } from './zone'

const value = <T>(r: { ok: true; value: T } | { ok: false }): T => {
  if (!r.ok) throw new Error('failed')
  return r.value
}
/** Channels 1-1 Analog, 1-2 Digital and 2-1; the scan list has them all, and sends on 1-2 as the GPS and the APRS do. */
const loaded = ((): Gd88Image => {
  const image = value(loadImage('radio.bin', sampleBytes()))
  const listed = value(writeList(image, SCAN_LISTS, 1, { name: 'Scan one', members: [0x10001, 0x20001, 0x10002], scan: { talkBack: true, txModeCode: 8, txChannel: 0x20001 } }))
  const gps = saveSettings(listed, 'dmr', { ...readSettings(listed, 'dmr'), gpsChannel: String(0x20001) }).image
  return saveSettings(gps, 'aprs', { ...readSettings(gps, 'aprs'), digital1Channel: String(0x20001), digital2Channel: String(CURRENT_CHANNEL) }).image
})()
const names = (image: Gd88Image) => readZones(image).map((z) => [z.name, ...readChannels(image, z.index).map((c) => c.name)])
/** What refers to a channel: the scan list's members, and where it, the GPS and the first APRS record send. */
const refs = (image: Gd88Image) => {
  const { members, scan } = readList(image, SCAN_LISTS, 1)
  return [members, scan?.txModeCode, scan?.txChannel, Number(readSettings(image, 'dmr').gpsChannel), Number(readSettings(image, 'aprs').digital1Channel)]
}
/** A changed image opens again as a file. */
const checked = (image: Gd88Image): Gd88Image => {
  value(loadImage('radio.bin', image.bytes))
  return image
}

describe('arranging the zones and channels', () => {
  it('moves a channel, and what refers to it follows', () => {
    const image = checked(arrangeChannels(loaded, 0, [1, 0]))
    expect(names(image)).toEqual([['Home', 'Digital', 'Analog'], ['Away', 'Full name!']])
    expect(refs(image)).toEqual([[0x20001, 0x10001, 0x10002], 8, 0x10001, 0x10001, 0x10001])
    expect([isChanged(loaded, image, 0, 0), isChanged(loaded, image, 0, 1)]).toEqual([false, false])
    expect(zonesChanged(loaded, image)).toBe(true)
    expect(listsChanged(renumbered(loaded, image), image, SCAN_LISTS)).toBe(false)
    expect(settingsChanged(renumbered(loaded, image), image, 'dmr')).toBe(false)
  })

  it('is as loaded once moved back', () => {
    const image = arrangeChannels(arrangeChannels(loaded, 0, [1, 0]), 0, [1, 0])
    expect(image.bytes).toEqual(loaded.bytes)
    expect(zonesChanged(loaded, image)).toBe(false)
  })

  it('moves a zone with its channels', () => {
    const image = checked(arrangeZones(loaded, [1, 0]))
    expect(names(image)).toEqual([['Away', 'Full name!'], ['Home', 'Analog', 'Digital']])
    expect(refs(image)).toEqual([[0x10002, 0x20002, 0x10001], 8, 0x20002, 0x20002, 0x20002])
  })

  it('removes a channel, and what refers to it', () => {
    const image = checked(arrangeChannels(loaded, 0, [0]))
    expect(names(image)).toEqual([['Home', 'Analog'], ['Away', 'Full name!']])
    expect(refs(image)).toEqual([[0x10001, 0x10002], 0, 0, 0, CURRENT_CHANNEL])
    expect(readList(image, SCAN_LISTS, 1).scan?.talkBack).toBe(true)
  })

  it('removes a zone with its channels', () => {
    const image = checked(arrangeZones(loaded, [1]))
    expect(names(image)).toEqual([['Away', 'Full name!']])
    expect(refs(image)).toEqual([[0x10001], 0, 0, 0, CURRENT_CHANNEL])
  })

  it('keeps a zone, and a channel in each', () => {
    expect(() => arrangeChannels(loaded, 1, [])).toThrow(RangeError)
    expect(() => arrangeZones(loaded, [])).toThrow(RangeError)
    expect(() => arrangeZones(loaded, [0, 0])).toThrow(RangeError)
    expect(() => arrangeZones(loaded, [0, 2])).toThrow(RangeError)
  })

  it('adds a channel as the last one of the zone', () => {
    const image = checked(addChannel(loaded, 0))
    expect(readChannel(image, 0, 2)).toEqual({ ...readChannel(loaded, 0, 1), name: 'CH 3' })
    expect(isChanged(loaded, image, 0, 2)).toBe(true)
    expect(restoreChannel(image, loaded, 0, 2)).toBe(image)
    expect(refs(image)).toEqual(refs(loaded))
  })

  it('adds a zone with a channel that only receives, and pages as they are needed', () => {
    let image = checked(addZone(loaded))
    expect(names(image).at(-1)).toEqual(['Zone 3', 'CH 1'])
    expect(readChannel(image, 2, 0)).toMatchObject({ type: 'digital', rxHz: 144_000_000, txHz: 144_000_000, rxOnly: true, highPower: false, rxColorCode: 1, txColorCode: 1, doubleSlot: true })
    for (let i = 0; i < 60; i++) {
      image = addChannel(image, 2)
    }
    // 3 zones and 64 channels of 32 bytes: 2 pages.
    expect(checked(image).bytes.length).toBe(57 * 2_048)
  })

  it('stops at the channels the radio holds', () => {
    const full = { ...loaded, bytes: loaded.bytes.slice() }
    full.bytes.set([MAX_CHANNELS & 0xff, MAX_CHANNELS >> 8], 0x1391)
    expect(() => addChannel(full, 0)).toThrow(RangeError)
    expect(() => addZone(full)).toThrow(RangeError)
  })

  it('restores a channel where it is now', () => {
    const image = arrangeChannels(loaded, 0, [1, 0])
    const edited = value(writeChannel(image, 0, 0, { ...readChannel(image, 0, 0), name: 'Other' }))
    expect(isChanged(loaded, edited, 0, 0)).toBe(true)
    expect(restoreChannel(edited, loaded, 0, 0).bytes).toEqual(image.bytes)
  })

  it('puts back all the zones, with what still refers to them', () => {
    const image = restoreZones(addZone(arrangeZones(arrangeChannels(loaded, 0, [1, 0]), [1, 0])), loaded)
    expect(image.bytes).toEqual(loaded.bytes)
    expect(zonesChanged(loaded, image)).toBe(false)
    const shorter = restoreZones(arrangeChannels(loaded, 0, [0]), loaded)
    expect(names(shorter)).toEqual(names(loaded))
    // The list lost a channel: that is a change of the list, which can be reverted.
    expect(listsChanged(renumbered(loaded, shorter), shorter, SCAN_LISTS)).toBe(true)
  })

  it('deletes all, and leaves a new zone or a new channel', () => {
    const none = checked(clearZones(loaded))
    expect(names(none)).toEqual([['Zone 1', 'CH 1']])
    expect(refs(none)).toEqual([[], 0, 0, 0, CURRENT_CHANNEL])
    expect(names(checked(clearChannels(loaded, 0)))).toEqual([['Home', 'CH 1'], ['Away', 'Full name!']])
    expect(names(restoreZones(none, loaded))).toEqual(names(loaded))
  })

  it('puts back the channels of one zone, where it is now', () => {
    const swapped = arrangeZones(loaded, [1, 0])
    expect([channelsChanged(loaded, swapped, 0), channelsChanged(loaded, swapped, 1)]).toEqual([false, false])
    const image = arrangeChannels(addChannel(swapped, 1), 1, [2, 1, 0])
    const edited = value(writeChannel(image, 1, 1, { ...readChannel(image, 1, 1), name: 'Other' }))
    expect(channelsChanged(loaded, edited, 1)).toBe(true)
    expect(restoreZoneChannels(edited, loaded, 1).bytes).toEqual(swapped.bytes)
    expect(channelsChanged(loaded, addZone(loaded), 2)).toBe(false)
  })
})
