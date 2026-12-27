import { describe, expect, it } from 'vitest'
import { readForm, saveForm, type SettingsForm } from '../../../codec/settings'
import type { Result } from '../../../codec/result'
import { setChannelUsed } from './channel'
import { bytesAt, FILE_LENGTH, loadImage, offsetOf, patchImage, type D878Image } from './image'
import { readMembers, ROAMING_KIND, writeMembers, ZONE_KIND } from './members'
import { addMessage, readMessage, removeMessage, usedMessages, writeMessage } from './messages'
import { dropLost, referredTo } from './references'
import { readRoamingChannels, writeRoamingChannel } from './roaming'
import { sampleBytes } from './sample.test-helper'
import { MENU_SETTINGS, SETTINGS_AREAS, SETTINGS_PARTS, settingsOf, textsOf } from './settings'
import { addAt, removeAt, ROAMING_CHANNELS, ROAMING_ZONES, ZONES } from './tables'

const must = <T>(result: Result<T>): T => {
  if (!result.ok) throw new Error(result.error.key)
  return result.value
}
const image = must(loadImage('radio.bin', sampleBytes()))
const setOf = (of: D878Image) => ({ menu: SETTINGS_PARTS.flatMap((part) => settingsOf(of, part)), texts: SETTINGS_PARTS.flatMap(textsOf) })
const all = setOf(image)
const change = (form: SettingsForm, of = image) => {
  const { bytes, errors } = saveForm(of.bytes, all, { ...readForm(of.bytes, all), ...form })
  return { image: { ...of, bytes }, errors }
}
/** The addresses that differ, in the settings and the rest of the file. */
const changed = (a: D878Image, b: D878Image): number[] =>
  SETTINGS_AREAS.flatMap(([start, length]) => Array.from({ length }, (_, i) => start + i).filter((at) => a.bytes[offsetOf(at)] !== b.bytes[offsetOf(at)]))
const differences = (a: D878Image, b: D878Image): number => a.bytes.reduce((n, byte, i) => n + (byte === b.bytes[i] ? 0 : 1), 0)
const at = (of: D878Image, address: number, length = 1) => [...bytesAt(of, address, length)]

describe('the settings', () => {
  it('are each in one part, with their own id', () => {
    const ids = [...all.menu, ...all.texts].map((s) => s.id)
    expect(new Set(ids).size).toBe(ids.length)
    // Depend on the image: 7 name a zone, 10 a channel, 4 an offset, 2 the code of the alarm.
    expect(all.menu.length).toBe(MENU_SETTINGS.length + 23)
  })

  it('do not share bits, and are all in the areas that the radio is asked for', () => {
    const owner = new Map<number, string>()
    const inside = SETTINGS_AREAS.map(([start, length]) => [offsetOf(start), offsetOf(start) + length] as const)
    const claim = (id: string, offset: number, mask: number) => {
      expect(inside.some(([start, end]) => offset >= start && offset < end), id).toBe(true)
      for (let bit = 0; bit < 8; bit++) {
        if (mask & (1 << bit)) {
          expect(owner.get(offset * 8 + bit), `${id} at ${offset.toString(16)}`).toBeUndefined()
          owner.set(offset * 8 + bit, id)
        }
      }
    }
    // Written over 0 and over 0xFF, a value touches only its own bits.
    const [zeros, ones] = [new Uint8Array(FILE_LENGTH), new Uint8Array(FILE_LENGTH).fill(0xff)]
    const [low] = inside[0] ?? [0]
    const [, high] = inside.at(-1) ?? [0, 0]
    for (const s of all.menu) {
      const codes = s.values.kind === 'number' ? [s.values.min, s.values.max] : s.values.options.map((o) => o.code)
      const masks = new Map<number, number>()
      for (const code of codes) {
        s.write(zeros, code)
        s.write(ones, code)
        expect([s.read(zeros), s.read(ones)], s.id).toEqual([code, code])
        for (let i = Math.min(low, high); i < Math.max(low, high); i++) {
          const mask = (zeros[i] ?? 0) | (~(ones[i] ?? 0) & 0xff)
          if (mask) masks.set(i, (masks.get(i) ?? 0) | mask)
        }
        zeros.fill(0, low, high)
        ones.fill(0xff, low, high)
      }
      masks.forEach((mask, offset) => claim(s.id, offset, mask))
    }
    for (const { id, offset, length, step = 1 } of all.texts) {
      for (let i = 0; i < length; i++) claim(id, offset + i * step, 0xff)
    }
  })

  it('are read, and change only their own bits', () => {
    expect(readForm(image.bytes, all)).toMatchObject({
      zoneA: '1', zoneB: '0', priorityZoneA: '255', bootZoneA: '1', bootChannelB: '2', lockKnob: '1', lockSide: '1', lockForced: '0', roamingZone: '0',
      startup1: 'WebCPS', startup2: '', startupPassword: '', offsetUhfA: '255', offsetUhfB: '1', broadcastFrequency: '88.0000', aprsCallsign: 'N0CALL', aprsSsid: '7', aprsFrequency1: '144.8000', digital1Channel: '4002', digital1Id: '0',
      aprsLatitude1: '39.5125', aprsLongitude1: '-9.1083', aprsLatitude2: '', aprsLongitude8: '',
    })
    const { image: next, errors } = change({ lockSide: '0', squelchB: '5', aprsAltitude: '300', digital2Id: '1234567', digital8Channel: '200', startup2: 'N0CALL' })
    expect(errors).toEqual({})
    expect(changed(image, next)).toEqual([
      0x250000a, 0x25000be, ...[0, 1, 2, 3, 4, 5].map((i) => 0x2500610 + i), 0x250104e, 0x250104f, 0x2501054, 0x2501055, 0x2501056, 0x2501057, 0x25010a6, 0x25010a7,
    ])
    expect(at(next, 0x25000be)).toEqual([0b11100011])
    expect(at(next, 0x2501054, 4)).toEqual([0x01, 0x23, 0x45, 0x67])
    expect(at(next, 0x250104e, 2)).toEqual([200, 0])
    expect(at(next, 0x25010a6, 2)).toEqual([0x2c, 0x01])
  })

  it('hold the password, the melodies and the ranges', () => {
    const { image: next, errors } = change({ startupPassword: '01234567', melodyResetHz2: '800', melodyResetTime2: '10', shiftUhfToB: '440', scanVhfFrom: '144', offsetVhfA: '0', dtmfKill: '1A*#' })
    expect(errors).toEqual({})
    expect(at(next, 0x2500620, 8)).toEqual([48, 49, 50, 51, 52, 53, 54, 55])
    expect([at(next, 0x250009c, 2), at(next, 0x25000a6, 2)]).toEqual([[0x20, 0x03], [10, 0]])
    expect([at(next, 0x2501430, 4), at(next, 0x2500060, 4)]).toEqual([[0, 0x63, 0x9f, 0x02], [0, 0xba, 0xdb, 0]])
    expect(at(next, 0x2500069)).toEqual([0])
    expect(at(next, 0x24c10b0, 5)).toEqual([1, 10, 14, 15, 0xff])
    expect(Object.keys(change({ startupPassword: '123x', offsetVhfA: '2', shiftUhfToB: '500' }).errors).sort()).toEqual(['menu.offsetVhfA', 'shiftUhfToB', 'startupPassword'])
  })

  it('hold a position in degrees, minutes and hundredths of a minute', () => {
    const { image: next } = change({ aprsLatitude3: '-0.5', aprsLongitude3: '179.9999', aprsFrequency8: '432.5' })
    expect([0x25010ce, 0x25010d5, 0x25010dc, 0x25010e3].map((address) => at(next, address)[0])).toEqual([0, 30, 0, 1])
    // To the nearest hundredth of a minute.
    expect([0x25010ea, 0x25010f1, 0x25010f8, 0x25010ff].map((address) => at(next, address)[0])).toEqual([179, 59, 99, 0])
    expect(at(next, 0x25010c4, 4)).toEqual([0x43, 0x25, 0, 0])
    const latitude = all.texts.find((s) => s.id === 'aprsLatitude1')
    for (let hundredths = 0; hundredths < 6_000; hundredths++) {
      const field = Uint8Array.of(39, Math.floor(hundredths / 100), hundredths % 100, 1)
      expect(latitude && must(latitude.encode(latitude.decode(field)))).toEqual([...field])
    }
  })

  it('refuse what the radio cannot hold, and then change nothing', () => {
    const wrong = { aprsLatitude1: '90.1', aprsLongitude1: '1.2.3', aprsFrequency1: '200', digital1Id: '16777216', rangingInterval: '4', squelchA: '6', zoneA: '2', startup1: 'x'.repeat(15) }
    const { image: next, errors } = change(wrong)
    expect(Object.keys(errors).sort()).toEqual(
      ['aprsFrequency1', 'aprsLatitude1', 'aprsLongitude1', 'menu.digital1Id', 'menu.rangingInterval', 'menu.squelchA', 'menu.zoneA', 'startup1'].sort(),
    )
    expect(differences(image, next)).toBe(0)
  })

  it('keep a value that is not known when it is not chosen again', () => {
    const odd = patchImage(image, [[0x2500000, new Uint8Array(0x100).fill(0xee)]])
    expect(differences(odd, change({}, odd).image)).toBe(0)
  })

  it('never name a zone or a channel that is no longer there', () => {
    const set = change({ priorityZoneA: '1', digital1Channel: '200' }).image
    expect(referredTo(set, ROAMING_ZONES).size).toBe(0)
    const next = dropLost(removeAt(removeAt(set, ZONES, 1), ROAMING_ZONES, 0))
    expect(readForm(next.bytes, all)).toMatchObject({ zoneA: '0', zoneB: '0', bootZoneA: '0', priorityZoneA: '255', priorityZoneB: '255', roamingZone: '0' })
    expect(readForm(dropLost(setChannelUsed(set, 200, false)).bytes, all).digital1Channel).toBe('4002')
    expect(differences(image, dropLost(image))).toBe(0)
  })

  it('start on the same channel when its zone is put in another order', () => {
    expect(at(writeMembers(image, ZONE_KIND, 0, [200, 0, 1]), 0x25000db)).toEqual([0])
    expect(at(writeMembers(image, ZONE_KIND, 1, []), 0x25000db)).toEqual([2])
  })
})

describe('the quick messages', () => {
  it('keep their places, and are in one chain', () => {
    expect(usedMessages(image).map((place) => readMessage(image, place))).toEqual(['On my way', 'QRX'])
    // The chain made here is the one written by hand in the sample.
    expect(differences(removeMessage(addMessage(image, 5, 'x'), 5), image)).toBe(0)
    const next = addMessage(image, 5, 'Hello')
    expect(usedMessages(next)).toEqual([0, 5, 8])
    expect([0, 1, 2, 3].map((i) => at(next, 0x1640002 + i * 16, 2))).toEqual([[5, 0], [8, 5], [255, 8], [255, 255]])
    expect(at(removeMessage(removeMessage(image, 0), 8), 0x1640000, 32)).toEqual(new Array<number>(32).fill(255))
  })

  it('refuse a text that is empty, too long or with accents', () => {
    const key = (text: string) => {
      const result = writeMessage(image, 0, text)
      return result.ok ? readMessage(result.value, 0) : result.error.key
    }
    expect(['', 'x'.repeat(100), 'però', 'x'.repeat(99)].map(key)).toEqual(['anytone/d878uvii:error.noText', 'error.nameLength', 'error.nameCharacter', 'x'.repeat(99)])
  })
})

describe('the roaming', () => {
  it('has its own channels and zones', () => {
    const [first, second] = readRoamingChannels(image)
    expect(first).toEqual({ place: 0, name: 'Relay one', rxHz: 430_100_000, txHz: 435_100_000, colorCode: 1, slotCode: 1 })
    expect(second).toMatchObject({ colorCode: 16, slotCode: 2 })
    expect(readMembers(image, ROAMING_KIND, 0)).toEqual([1, 0])
    if (!first) throw new Error('no channel')
    const next = must(writeRoamingChannel(image, first, { txHz: 438_000_000, slotCode: 2, name: 'Relay' }))
    expect(at(next, 0x1040000, 17)).toEqual([0x43, 1, 0, 0, 0x43, 0x80, 0, 0, 1, 2, ...new TextEncoder().encode('Relay'), 0, 0])
    expect(writeRoamingChannel(image, first, { rxHz: 200_000_000 })).toMatchObject({ ok: false, error: { key: 'anytone/d878uvii:error.frequency' } })
    expect(differences(image, must(writeRoamingChannel(image, first, {})))).toBe(0)
  })

  it('keeps a channel while a zone holds it', () => {
    expect(referredTo(image, ROAMING_CHANNELS)).toEqual(new Set([0, 1]))
    const more = addAt(image, ROAMING_CHANNELS, 2, 'New 3')
    expect(readRoamingChannels(more)[2]).toEqual({ place: 2, name: 'New 3', rxHz: 145_500_000, txHz: 145_500_000, colorCode: 16, slotCode: 2 })
    expect(readMembers(dropLost(removeAt(image, ROAMING_CHANNELS, 0)), ROAMING_KIND, 0)).toEqual([1])
  })
})
