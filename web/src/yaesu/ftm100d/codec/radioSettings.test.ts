import { isDeepStrictEqual } from 'node:util'
import type { Label } from '../../../codec/result'
import { describe, expect, it } from 'vitest'
import { loadImage, type RadioImage } from './image'
import { fullBackup, memoryBackup } from './sample.test-helper'
import { isAllowed, MENU_SETTINGS, valueLabel } from './menuSettings'
import {
  readSettingsEdit,
  restoreSettings,
  settingsChanged,
  shownSettings,
  validateSettings,
  writeSettings,
  type SettingsEdit,
} from './radioSettings'

const load = (fileName: string, bytes: Uint8Array): RadioImage => {
  const r = loadImage(fileName, bytes)
  if (!r.ok) throw new Error(r.error.key)
  return r.value
}

const full = load('CLNFTM100D.dat', fullBackup())

const changedOffsets = (a: RadioImage, b: RadioImage): number[] =>
  [...a.bytes].flatMap((v, i) => (v === b.bytes[i] ? [] : [i]))

const written = (edit: Partial<SettingsEdit>): RadioImage => {
  const r = writeSettings(full, { ...readSettingsEdit(full), ...edit })
  if (!r.ok) throw new Error(r.error.key)
  return r.value
}

describe('radio settings', () => {
  it('reads the settings of the sample', () => {
    const s = readSettingsEdit(full)
    expect(s.digitalCallsign).toBe('N0CALL/100')
    expect(s.aprsCallsign).toBe('N0CALL')
    expect(s.aprsSsid).toBe(9)
    expect(s.symbols).toEqual(['/>', '/R', '/-', 'YY'])
    expect(s.smartBeaconing).toEqual([0, 1, 2].map(() => [5, 70, 30, 120, 28, 26, 30]))
  })

  it('changes nothing when saved as read', () => {
    expect(writeSettings(full, readSettingsEdit(full))).toEqual({ ok: true, value: full })
  })

  it('writes each setting in its own bytes only', () => {
    // N0CALL/100 → N1CALL: only the differing character and the new padding change.
    expect(changedOffsets(full, written({ digitalCallsign: 'N1CALL' }))).toEqual([1, 6, 7, 8, 9].map((i) => 0x2b8 + i))
    const shorter = written({ digitalCallsign: 'N1CALL' })
    expect([...shorter.bytes.subarray(0x2b8, 0x2c2)]).toEqual([...'N1CALL'].map((c) => c.charCodeAt(0)).concat([0xff, 0xff, 0xff, 0xff]))
    expect([...written({ aprsCallsign: 'TEST1' }).bytes.subarray(0x508, 0x50f)]).toEqual([
      0x54, 0x45, 0x53, 0x54, 0x31, 0xca, 0x09,
    ])
    expect(changedOffsets(full, written({ aprsSsid: null }))).toEqual([0x50e])
    expect(written({ aprsSsid: null }).bytes[0x50e]).toBe(0xca)
    expect(changedOffsets(full, written({ symbols: ['/>', '/R', '/k', 'YY'] }))).toEqual([0x527])
    const profiles = readSettingsEdit(full).smartBeaconing.map((p) => [...p])
    profiles[1] = [10, 80, 20, 60, 30, 20, 15]
    const after = written({ smartBeaconing: profiles })
    expect(changedOffsets(full, after).every((o) => o >= 0x552 && o < 0x559)).toBe(true)
    expect(readSettingsEdit(after).smartBeaconing[1]).toEqual([10, 80, 20, 60, 30, 20, 15])
  })

  it('refuses values outside the radio ranges', () => {
    const s = readSettingsEdit(full)
    expect(validateSettings({ ...s, digitalCallsign: 'n0call' })).toHaveProperty('digitalCallsign')
    expect(validateSettings({ ...s, digitalCallsign: 'N0CALL/1000' })).toHaveProperty('digitalCallsign')
    expect(validateSettings({ ...s, aprsCallsign: 'N0CALL1' })).toHaveProperty('aprsCallsign')
    expect(validateSettings({ ...s, aprsSsid: 16 })).toHaveProperty('aprsSsid')
    expect(validateSettings({ ...s, symbols: ['/>', '/', '/-', 'YY'] })).toHaveProperty(['symbols.1'])
    const profiles = s.smartBeaconing.map((p) => [...p])
    profiles[2] = [1, 70, 30, 120, 28, 26, 30]
    expect(validateSettings({ ...s, smartBeaconing: profiles })).toHaveProperty(['smartBeaconing.2.0'])
    expect(writeSettings(full, { ...s, aprsSsid: 16 }).ok).toBe(false)
  })

  it('tells changed settings and restores them', () => {
    const after = written({ aprsSsid: 7 })
    expect(settingsChanged(full, after)).toBe(true)
    expect(settingsChanged(full, restoreSettings(after, full))).toBe(false)
  })

  it('is not offered for a memory backup', () => {
    const memory = load('MEMFTM100D.dat', memoryBackup())
    expect(writeSettings(memory, readSettingsEdit(full)).ok).toBe(false)
    expect(settingsChanged(memory, memory)).toBe(false)
  })

  it('reads the menu settings of the sample (menuSettings.ts)', () => {
    const menu = readSettingsEdit(full).menu
    const label = (id: string): Label => {
      const m = MENU_SETTINGS.find((x) => x.id === id)
      if (!m) throw new Error(id)
      return valueLabel(m, menu[id] ?? -1)
    }
    expect(label('lcdBrightness')).toBe('4')
    expect(label('lcdContrast')).toBe('0')
    expect(label('micGain')).toBe('HIGH')
    expect(label('amsTxMode')).toBe('TX MANUAL')
    expect(label('digitalPopup')).toBe('10 s')
    expect(label('positionSet')).toBe('MANUAL')
    expect(label('smartBeaconing')).toBe('TYPE 1')
    expect(label('timeZone')).toBe('UTC +2:00')
    expect(label('gpsDatum')).toBe('WGS-84')
    expect(label('beaconInterval')).toBe('30 s')
    expect(label('beaconRateLimit')).toBe('10 s')
    expect(label('beaconTx')).toBe('ON')
    expect(label('comOutput')).toBe('PACKET')
    // The APRS filter of the sample is the manual's default: all on except OTHER.
    expect([0, 1, 2, 3, 4, 5, 6].map((n) => menu[`aprsFilter${n}`])).toEqual([1, 1, 1, 1, 1, 1, 0])
    expect([menu.pagerRx1, menu.pagerRx2, menu.pagerTx1, menu.pagerTx2]).toEqual([5, 47, 5, 47])
    // Every setting of the sample holds a value the editor knows.
    MENU_SETTINGS.forEach((m) => expect(isAllowed(m, menu[m.id] ?? -1), m.id).toBe(true))
  })

  it('writes a menu setting in its own bits only', () => {
    const menu = (change: Record<string, number>): RadioImage =>
      written({ menu: { ...readSettingsEdit(full).menu, ...change } })
    expect(changedOffsets(full, menu({ micGain: 4 }))).toEqual([0x2c7])
    expect(menu({ micGain: 4 }).bytes[0x2c7]).toBe(4)
    // One bit of a shared byte: OTHER is bit 6 of 0x538.
    expect(menu({ aprsFilter6: 1 }).bytes[0x538]).toBe(0x7f)
    // Two settings in one byte (0x534): modem bit 0 and APRS data speed bit 6.
    expect(menu({ aprsModem: 1, dataSpeedAprs: 1 }).bytes[0x534]).toBe(0x41)
    expect(menu({ pagerTx2: 50 }).bytes[0x2cd]).toBe(49)
    expect(menu({ timeZone: 0x80 | 7 }).bytes[0x0a8]).toBe(0x87)
    expect(menu({ beaconTx: 1 }).bytes[0x533]).toBe((0x4c & ~0x60) | 0x20)
    // GPS log 5 s = option 3: bit 7 set, bits 6-0 = 2. Back to OFF keeps the interval bits.
    const log = menu({ gpsLog: 3 })
    expect(log.bytes[0x0b4]).toBe(0x82)
    const logOff = writeSettings(log, { ...readSettingsEdit(log), menu: { ...readSettingsEdit(log).menu, gpsLog: 0 } })
    if (!logOff.ok) throw new Error(logOff.error.key)
    expect(logOff.value.bytes[0x0b4]).toBe(0x02)
    // Beep spans two bytes: HIGH sets bit 3 of 0x0EB and bit 4 of 0x0FA.
    const high = menu({ beep: 3 })
    expect(changedOffsets(full, high).every((o) => o === 0x0eb || o === 0x0fa)).toBe(true)
    expect(readSettingsEdit(high).menu.beep).toBe(3)
  })

  it('refuses menu values that are not options or out of range', () => {
    const s = readSettingsEdit(full)
    expect(validateSettings({ ...s, menu: { ...s.menu, micGain: 5 } }, s)).toHaveProperty(['menu.micGain'])
    expect(validateSettings({ ...s, menu: { ...s.menu, pagerRx1: 51 } }, s)).toHaveProperty(['menu.pagerRx1'])
    expect(validateSettings({ ...s, menu: { ...s.menu, gpsDatum: 0 } }, s)).toHaveProperty(['menu.gpsDatum'])
    // A value the radio holds is kept even when it is not a known option.
    const odd = { ...s, menu: { ...s.menu, micGain: 9 } }
    expect(validateSettings(odd, odd)).toEqual({})
  })

  it('shows the read-only settings with the values of the sample', () => {
    const all = shownSettings(full).flatMap((g) => g.settings)
    const value = (key: string, values = {}) =>
      all.find((s) => s.label.key === `yaesu/ftm100d:shown.${key}` && isDeepStrictEqual(s.label.values ?? {}, values))?.value
    expect(value('activeBand', { side: 'A' })).toBe('UHF (400–480 MHz)')
    expect(value('vfo', { side: 'A', band: 'UHF (400–480 MHz)' })).toBe('433.5500 MHz')
    expect(value('myPosition')).toBe('41° 54.25′ N, 123° 45.67′ W')
    expect(value('wiresX')).toBe('145.3750 MHz')
  })
})
