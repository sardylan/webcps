import { describe, expect, it } from 'vitest'
import { loadImage, type Gd88Image } from './image'
import { restoreLists } from './listOrder'
import { channelRefs, CURRENT_CHANNEL, listsChanged, readList, readListNames, RX_GROUPS, SCAN_LISTS, writeList } from './lists'
import { sampleBytes } from './sample.test-helper'
import { MENU_SETTINGS, readSettings, restoreSettings, saveSettings, settingsChanged, settingsOf, TEXT_SETTINGS, type SettingsTab } from './settings'

const sample = (): Gd88Image => {
  const result = loadImage('radio.bin', sampleBytes())
  if (!result.ok) throw new Error(result.error.key)
  return result.value
}
const TABS: readonly SettingsTab[] = ['device', 'radio', 'menu', 'other', 'dmr', 'aprs', 'buttons']
const diff = (a: Gd88Image, b: Gd88Image): number[] => [...a.bytes.keys()].filter((i) => a.bytes[i] !== b.bytes[i])
const change = (tab: SettingsTab, form: Record<string, string>) => {
  const image = sample()
  return saveSettings(image, tab, { ...readSettings(image, tab), ...form })
}

describe('GD-88 settings', () => {
  it('are each in one tab, with their own id', () => {
    const shown = TABS.flatMap((tab) => settingsOf(sample(), tab).map((s) => s.id))
    expect(new Set(shown).size).toBe(shown.length)
    // The GPS channel and the 8 channels of the digital APRS depend on the image.
    expect(shown.length).toBe(MENU_SETTINGS.length + 9)
    const texts = TEXT_SETTINGS.map((s) => s.id)
    expect(new Set([...shown, ...texts]).size).toBe(shown.length + texts.length)
  })

  it('do not share bits', () => {
    const used = new Set<string>()
    for (const s of settingsOf(sample(), 'radio').concat(...TABS.slice(2).map((tab) => settingsOf(sample(), tab)), settingsOf(sample(), 'device'))) {
      const zeros = new Uint8Array(0x2000)
      const values = s.values.kind === 'number' ? [s.values.max] : s.values.options.map((o) => o.code)
      const mask = new Uint8Array(0x2000)
      for (const value of values) {
        const bytes = zeros.slice()
        s.write(bytes, value)
        bytes.forEach((b, i) => (mask[i] = (mask[i] ?? 0) | b))
        expect(s.read(bytes), s.id).toBe(value)
      }
      mask.forEach((bits, i) => {
        for (let bit = 0; bit < 8; bit++) {
          if (bits & (1 << bit)) {
            expect(used.has(`${i}.${bit}`), `${s.id} at ${i.toString(16)}`).toBe(false)
            used.add(`${i}.${bit}`)
          }
        }
      })
    }
  })

  it('change only their own bits', () => {
    const { image, errors } = change('radio', { squelchB: '5', keyLock: String(0x44) })
    expect(errors).toEqual({})
    expect(diff(sample(), image)).toEqual([0x93, 0x95])
    expect([image.bytes[0x93], image.bytes[0x95]]).toEqual([0x50, 0x44])
    expect(settingsChanged(sample(), image, 'radio')).toBe(true)
    expect(settingsChanged(sample(), image, 'menu')).toBe(false)
    expect(diff(sample(), restoreSettings(image, sample(), 'radio'))).toEqual([])
  })

  it('store the texts and numbers of the APRS', () => {
    const { image, errors } = change('aprs', { aprsFrequency: '144.8', aprsLatitude: '39.5', aprsCallsign: 'N0CALL', digital2Id: '1234567', digital2Channel: '65538' })
    expect(errors).toEqual({})
    expect([...image.bytes.subarray(0xe99, 0xe9d)]).toEqual([0x80, 0xf2, 0xdc, 0])
    expect(readSettings(image, 'aprs')).toMatchObject({ aprsFrequency: '144.8000', aprsLatitude: '39.50000', aprsCallsign: 'N0CALL', digital2Id: '1234567', digital2Channel: '65538' })
  })

  it('refuse what the radio cannot hold, and then change nothing', () => {
    const { image, errors } = change('aprs', { aprsFrequency: '200', aprsLongitude: '180', aprsManualInterval: '256', digital1Channel: '99', aprsSsid: '3' })
    expect(Object.keys(errors).sort()).toEqual(['aprsFrequency', 'aprsLongitude', 'menu.aprsManualInterval', 'menu.digital1Channel'])
    expect(diff(sample(), image)).toEqual([])
    expect(Object.keys(change('device', { dmrId: '' }).errors)).toEqual(['dmrId'])
  })

  it('keep what is not retyped, also when it is not a known value', () => {
    const image = sample()
    image.bytes.fill(0xff, 0x93, 0xd6)
    expect(diff(image, saveSettings(image, 'radio', readSettings(image, 'radio')).image)).toEqual([])
  })

  it('offer the channels of the image', () => {
    expect([...channelRefs(sample())]).toEqual([[0x10001, 'Home - Analog'], [0x20001, 'Home - Digital'], [0x10002, 'Away - Full name!']])
    const { image } = change('dmr', { gpsChannel: String(CURRENT_CHANNEL) })
    expect([...image.bytes.subarray(0x1354, 0x1358)]).toEqual([255, 255, 255, 255])
  })
})

describe('GD-88 lists', () => {
  it('are changed and put back', () => {
    const image = sample()
    const list = { ...readList(image, RX_GROUPS, 2), members: [3, 1] }
    const written = writeList(image, RX_GROUPS, 2, list)
    if (!written.ok) throw new Error(written.error.key)
    expect(readList(written.value, RX_GROUPS, 2)).toEqual({ name: 'Group two', members: [3, 1] })
    expect(diff(image, written.value)).toEqual([0xe6bf + 210 + 10, 0xe6bf + 210 + 12])
    expect(listsChanged(image, written.value, RX_GROUPS)).toBe(true)
    expect(listsChanged(image, written.value, SCAN_LISTS)).toBe(false)
    expect(diff(image, restoreLists(written.value, image, RX_GROUPS))).toEqual([])
  })

  it('are made in a free place', () => {
    const image = sample()
    const list = { name: 'Scan two', members: [0x10001, 0x10002], scan: { talkBack: true, txModeCode: 8, txChannel: 0x10002 } }
    const written = writeList(image, SCAN_LISTS, 2, list)
    if (!written.ok) throw new Error(written.error.key)
    expect(readList(written.value, SCAN_LISTS, 2)).toEqual(list)
    expect([...readListNames(written.value, SCAN_LISTS)]).toEqual([[1, 'Scan one'], [2, 'Scan two']])
  })

  it('refuse members that do not exist, too many of them, and no name', () => {
    const image = sample()
    const error = (change: object) => {
      const result = writeList(image, RX_GROUPS, 2, { ...readList(image, RX_GROUPS, 2), ...change })
      return result.ok ? null : result.error.key
    }
    expect(error({ members: [4] })).toBe('error.option')
    expect(error({ members: Array.from({ length: 101 }, () => 1) })).toBe('radioddity/gd88:error.members')
    expect(error({ name: '' })).toBe('radioddity/gd88:error.noName')
  })
})
