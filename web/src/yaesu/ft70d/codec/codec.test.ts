import { describe, expect, it } from 'vitest'
import { editOf, isChanged, readChannel, readChannels, restoreChannel, setEnabled, slotLabel, SLOT_COUNT, writeChannel, type ChannelEdit } from './channel'
import { decodeName, dtmfCharacter, encodeName, nameCharacter } from './charset'
import { checkFrequency, decodeKhz, encodeKhz, onGrid } from './frequency'
import { ft70dFile, BUFFER_SIZE, formatIdentification, ID_LENGTH, imgFile, loadImage, type Ft70Image } from './image'
import { DEFAULT_RECORD, SAMPLE_ID, sampleBuffer, sampleImageFile } from './sample.test-helper'
import { readSettingsEdit, restoreSettings, settingsChanged, validateSettings, writeSettings } from './settings'

const load = (bytes: Uint8Array, name = 'radio.img'): Ft70Image => {
  const r = loadImage(name, bytes)
  if (!r.ok) throw new Error(r.error.key)
  return r.value
}

const image = load(sampleImageFile())

const write = (img: Ft70Image, slot: number, change: Partial<ChannelEdit>): Ft70Image => {
  const r = writeChannel(img, slot, { ...editOf(readChannel(img, slot)), ...change })
  if (!r.ok) throw new Error(r.error.key)
  return r.value
}

/** Offsets where two buffers differ. */
const diff = (a: Uint8Array, b: Uint8Array): number[] => [...a.keys()].filter((i) => a[i] !== b[i])

describe('loadImage', () => {
  it('reads an image as the radio sends it, and writes it back the same', () => {
    expect(image.id).toEqual(SAMPLE_ID)
    expect(image.bytes).toHaveLength(BUFFER_SIZE)
    expect(imgFile(image)).toEqual(sampleImageFile())
  })

  it('keeps what follows the image in a CHIRP file', () => {
    const file = sampleImageFile(sampleBuffer(), Uint8Array.of(0x00, 0xff, 0x63, 0x68))
    expect(imgFile(load(file))).toEqual(file)
  })

  it('refuses a damaged image', () => {
    const file = sampleImageFile()
    file[ID_LENGTH + 100] = (file[ID_LENGTH + 100] ?? 0) ^ 1
    expect(loadImage('x.img', file)).toEqual({ ok: false, error: { key: 'yaesu/ft70d:error.damaged' } })
  })

  it('reads the bare buffer when the blocks the radio sums hold their sums', () => {
    const bare = load(sampleBuffer(), 'default_en.dat')
    expect(bare.id).toBeNull()
    expect(bare.bytes).toEqual(sampleBuffer())
    expect(imgFile(bare)).toBeNull()
    const broken = sampleBuffer()
    broken[1472] = 1
    expect(loadImage('x.dat', broken).ok).toBe(false)
    expect(loadImage('x.dat', new Uint8Array(1000)).ok).toBe(false)
  })

  it('finds the buffer in a .ft70d document and changes only it', () => {
    const before = Uint8Array.of(0x00, 0x01, 0x02, 0x0f, 0x05, 0x00, 0x00, 0x00, 0xc0, 0xfe, 0x00, 0x00, 0x02)
    const after = Uint8Array.of(0x09, 0x06, 0x00, 0x00, 0x00, 0x0b)
    const file = new Uint8Array([...before, ...sampleBuffer(), ...after])
    const doc = load(file, 'mine.ft70d')
    expect(doc.container.kind).toBe('document')
    const edited = write(doc, 0, { name: 'HOME' })
    expect(doc.id).toBeNull()
    expect(diff(file, ft70dFile(edited)).every((i) => i >= before.length + 11_584 && i < before.length + 11_616)).toBe(true)
  })

  it('saves any image as a new .ft70d document, with the identification at the start of the buffer', () => {
    const file = ft70dFile(image)
    // Header, library and class records, then the buffer.
    expect(file).toHaveLength(65_528)
    expect(Array.from(file.subarray(0, 5))).toEqual([0x00, 0x01, 0x00, 0x00, 0x00])
    expect(new TextDecoder().decode(file.subarray(23, 84))).toBe('ADMS10, Version=1.0.1.0, Culture=neutral, PublicKeyToken=null')
    expect(Array.from(file.subarray(232, 242))).toEqual([0x0f, 0x03, 0x00, 0x00, 0x00, 0xc0, 0xfe, 0x00, 0x00, 0x02])
    expect(Array.from(file.subarray(file.length - 6))).toEqual([0x00, 0x00, 0x00, 0x0d, 0x0a, 0x0b])
    const back = load(file, 'mine.ft70d')
    expect(back.container.kind).toBe('document')
    expect(back.id).toEqual(SAMPLE_ID)
    expect(back.bytes.subarray(ID_LENGTH)).toEqual(image.bytes.subarray(ID_LENGTH))
    // Written back to an image, the identification stays in the buffer.
    expect(imgFile(back)?.subarray(0, ID_LENGTH)).toEqual(SAMPLE_ID)
  })

  it('names the identification', () => {
    expect(formatIdentification(SAMPLE_ID)).toEqual({
      key: 'yaesu/ft70d:file.identification',
      values: { cpu: expect.any(String), country: expect.any(String), bytes: expect.stringMatching(/^[0-9a-f ]+$/) },
    })
  })
})

describe('frequencies', () => {
  it('stores whole kHz and finds the rest from the channel grid', () => {
    expect(decodeKhz(Uint8Array.of(0x14, 0x50, 0x00))).toBe(145_000)
    expect(decodeKhz(Uint8Array.of(0xff, 0xff, 0xff))).toBeNull()
    expect(encodeKhz(430_062)).toEqual(Uint8Array.of(0x43, 0x00, 0x62))
    expect(onGrid(145_006, 1)).toBe(145_006_250)
    expect(onGrid(145_012, 1)).toBe(145_012_500)
    expect(onGrid(145_025, 1)).toBe(145_025_000)
    expect(onGrid(118_008, 3)).toBe(118_008_330)
    expect(onGrid(118_016, 3)).toBe(118_016_670)
    expect(onGrid(118_025, 3)).toBe(118_025_000)
    expect(onGrid(145_006, 0)).toBe(145_006_000)
  })

  it('accepts a frequency only on the grid of its step', () => {
    expect(checkFrequency(145_006_250, 1).ok).toBe(true)
    expect(checkFrequency(145_006_250, 0).ok).toBe(false)
    expect(checkFrequency(118_008_330, 3).ok).toBe(true)
    expect(checkFrequency(100_000, 0).ok).toBe(false)
  })
})

describe('names', () => {
  it('uses the radio table and 0xFF padding', () => {
    expect(encodeName('RPT #1').slice(0, 7)).toEqual(Uint8Array.of(0x52, 0x50, 0x54, 0x20, 0xff, 0x31, 0xff))
    expect(decodeName(encodeName('AB-12/Ω'))).toEqual({ text: 'AB-12/Ω', exact: true })
    expect(decodeName(Uint8Array.of(0x41, 0x61, 0xff))).toEqual({ text: 'A?', exact: false })
  })

  it('turns lower case into capitals as typed, and never stores it', () => {
    expect([...'aZ9#é'].map(nameCharacter)).toEqual(['A', 'Z', '9', null, null])
    const s = readSettingsEdit(image)
    expect(writeChannel(image, 1, { ...editOf(readChannel(image, 1)), name: 'rpt' }).ok).toBe(false)
    expect(writeSettings(image, { ...s, openingText: 'hello' }).ok).toBe(false)
    expect(writeSettings(image, { ...s, callsign: 'n0call' }).ok).toBe(false)
  })
})

describe('channels', () => {
  const channels = readChannels(image)

  it('labels the memories, PMS pairs, skip-search and home channels', () => {
    expect(SLOT_COUNT).toBe(900 + 100 + 99 + 12)
    expect([0, 899, 900, 901, 902, 1000, 1098, 1099, 1110].map(slotLabel)).toEqual(['1', '900', 'L1', 'U1', 'L2', 'S1', 'S99', 'H1', 'H12'])
  })

  it("reads the default memory", () => {
    expect(channels[0]).toMatchObject({
      used: true,
      valid: true,
      rxHz: 145_000_000,
      duplex: 'simplex',
      offsetHz: 600_000,
      stepCode: 4,
      modeCode: 0,
      digital: 'ams-analog',
      powerCode: 3,
      squelchCode: 0,
      toneIndex: 12,
      prToneCode: 13,
      name: '',
      showName: false,
    })
  })

  it('reads a programmed memory', () => {
    expect(channels[1]).toMatchObject({
      used: true,
      rxHz: 430_062_500,
      duplex: 'minus',
      offsetHz: 1_600_000,
      squelchCode: 2,
      toneIndex: 8,
      digital: 'dn',
      powerCode: 1,
      skipCode: 1,
      name: 'RPT-70',
      showName: true,
    })
  })

  it('reads empty and switched-off slots', () => {
    expect(channels[2]).toMatchObject({ used: false, valid: false })
    expect(channels[900]).toMatchObject({ used: false, valid: true, rxHz: 144_000_000 })
    expect(channels[1099]).toMatchObject({ used: true, switchable: false, valid: false })
  })

  it('writes a channel touching only its record and directory byte', () => {
    const edited = write(image, 1, { rxHz: 145_612_500, duplex: 'minus', offsetHz: 600_000, name: 'RPT 2', digital: 'analog', skipCode: 0 })
    expect(readChannel(edited, 1)).toMatchObject({ rxHz: 145_612_500, offsetHz: 600_000, name: 'RPT 2', digital: 'analog', skipCode: 0, toneIndex: 8 })
    expect(diff(image.bytes, edited.bytes).every((i) => (i >= 11_616 && i < 11_648) || i === 10_241)).toBe(true)
    expect(isChanged(image, edited, 1)).toBe(true)
    expect(isChanged(image, edited, 0)).toBe(false)
    expect(restoreChannel(edited, image, 1).bytes).toEqual(image.bytes)
  })

  it('saving without a change keeps the record byte for byte', () => {
    expect(write(image, 1, {}).bytes).toEqual(image.bytes)
    expect(write(image, 0, {}).bytes).toEqual(image.bytes)
  })

  it('stores each digital mode', () => {
    const bits = (digital: ChannelEdit['digital'], modeCode = 0) => {
      const r = write(image, 1, { digital, modeCode }).bytes
      return [(r[11_616 + 5] ?? 0) >> 4 & 3, (r[11_616 + 30] ?? 0) >> 6]
    }
    expect(bits('analog')).toEqual([0, 0])
    expect(bits('dn')).toEqual([2, 0])
    expect(bits('vw')).toEqual([3, 1])
    expect(bits('ams-analog')).toEqual([1, 2])
    expect(bits('ams-analog', 1)).toEqual([1, 3])
    expect(bits('ams-dn')).toEqual([1, 0])
    expect(bits('ams-vw')).toEqual([1, 1])
  })

  it('keeps the step grid in byte 0', () => {
    const r = write(image, 1, { stepCode: 2, rxHz: 118_008_330, modeCode: 1 })
    expect((r.bytes[11_616] ?? 0) & 0x0f).toBe(0x0f)
    expect(readChannel(r, 1).rxHz).toBe(118_008_330)
    expect(writeChannel(image, 1, { ...editOf(readChannel(image, 1)), stepCode: 0 }).ok).toBe(false)
  })

  it('switches channels off and on, keeping the data', () => {
    const off = setEnabled(image, 1, false)
    expect(readChannel(off, 1)).toMatchObject({ used: false, name: 'RPT-70', skipCode: 1 })
    expect(setEnabled(off, 1, true).bytes).toEqual(image.bytes)
    const fresh = setEnabled(image, 2, true)
    expect(readChannel(fresh, 2)).toMatchObject({ used: true, valid: true, rxHz: 145_000_000 })
    expect(fresh.bytes.subarray(11_648, 11_680)).toEqual(DEFAULT_RECORD)
    expect(setEnabled(image, 1099, false)).toBe(image)
  })

  it('writes a slot never used from the default record', () => {
    const r = write(image, 5, { rxHz: 433_500_000, name: 'S20' })
    expect(readChannel(r, 5)).toMatchObject({ used: true, rxHz: 433_500_000, name: 'S20', stepCode: 4 })
  })

  it('keeps a longer name already stored until it is changed', () => {
    const bytes = sampleBuffer()
    // PMS L1, in use, named "LONG TAG": 8 characters, of which the radio shows 6.
    bytes[10_240 + 1000] = 0x03
    bytes.set([...'LONG TAG'].map((c) => c.charCodeAt(0)), 43_584 + 8)
    const long = load(bytes, 'long.dat')
    expect(readChannel(long, 900).name).toBe('LONG TAG')
    expect(write(long, 900, { powerCode: 1 }).bytes.subarray(43_592, 43_608)).toEqual(bytes.subarray(43_592, 43_608))
    expect(readChannel(write(long, 900, { name: 'TAG' }), 900).name).toBe('TAG')
    expect(writeChannel(long, 900, { ...editOf(readChannel(long, 900)), name: 'LONG TA' }).ok).toBe(false)
  })

  it('changes only the bit of the automatic step or mode', () => {
    expect(readChannel(image, 0)).toMatchObject({ autoStep: true, autoMode: true })
    const last = (change: Partial<ChannelEdit>) => write(image, 0, change).bytes[11_584 + 31]
    expect(last({ autoStep: false })).toBe(0x08)
    expect(last({ autoMode: false })).toBe(0x10)
  })

  it('refuses what the radio cannot store', () => {
    const base = editOf(readChannel(image, 1))
    expect(writeChannel(image, 1, { ...base, name: 'lower#' }).ok).toBe(false)
    expect(writeChannel(image, 1, { ...base, name: 'A'.repeat(7) }).ok).toBe(false)
    expect(writeChannel(image, 1, { ...base, name: 'A'.repeat(6) }).ok).toBe(true)
    expect(writeChannel(image, 1, { ...base, offsetHz: 600_500 }).ok).toBe(false)
    expect(writeChannel(image, 1, { ...base, toneIndex: 50 }).ok).toBe(false)
    expect(writeChannel(image, 1, { ...base, squelchCode: 5 }).ok).toBe(false)
  })
})

describe('settings', () => {
  it('reads the callsign and the menu values', () => {
    const s = readSettingsEdit(image)
    expect(s.callsign).toBe('N0CALL')
    expect(s.menu.micGain).toBe(4)
    expect(s.menu.apo).toBe(3)
  })

  it('writes only what changed, within the settings regions', () => {
    const s = readSettingsEdit(image)
    expect(writeSettings(image, s)).toEqual({ ok: true, value: image })
    const r = writeSettings(image, { ...s, callsign: 'N0CALL/P', menu: { ...s.menu, micGain: 8, pagerRx1: 5 } })
    if (!r.ok) throw new Error(r.error.key)
    expect(readSettingsEdit(r.value)).toMatchObject({ callsign: 'N0CALL/P', menu: { micGain: 8, pagerRx1: 5 } })
    expect(r.value.bytes[1088 + 72]).toBe(4)
    expect(diff(image.bytes, r.value.bytes)).toEqual([1088 + 72, 1088 + 141, 52_928 + 12, 52_928 + 13])
    expect(settingsChanged(image, r.value)).toBe(true)
    expect(restoreSettings(r.value, image).bytes).toEqual(image.bytes)
  })

  it('limits a new opening message to 6 characters, and keeps a longer one stored', () => {
    const bytes = sampleBuffer()
    bytes.set([...'WELCOME'].map((c) => c.charCodeAt(0)), 1088 + 56)
    const long = load(bytes, 'long.dat')
    const s = readSettingsEdit(long)
    expect(s.openingText).toBe('WELCOME')
    expect(validateSettings(s, s).openingText).toBeUndefined()
    expect(validateSettings({ ...s, openingText: 'WELCOMES' }, s).openingText).toBeDefined()
    const r = writeSettings(long, { ...s, openingText: 'WELCO' })
    if (!r.ok) throw new Error(r.error.key)
    expect(diff(bytes, r.value.bytes)).toEqual([1088 + 61, 1088 + 62])
  })

  it('writes bank names, DTMF memories and the password where the radio keeps them', () => {
    const s = readSettingsEdit(image)
    expect(s).toMatchObject({ password: '', dtmf: Array(10).fill(''), banks: Array(24).fill('') })
    const edit = { ...s, password: '1D*#', dtmf: s.dtmf.with(9, '12AB*#-'), banks: s.banks.with(1, 'BANK B') }
    const r = writeSettings(image, edit)
    if (!r.ok) throw new Error(r.error.key)
    expect(readSettingsEdit(r.value)).toEqual(edit)
    const at = (offset: number, length: number) => [...r.value.bytes.subarray(offset, offset + length)]
    expect(at(1088 + 76, 4)).toEqual([1, 13, 14, 15])
    expect(at(2368 + 9 * 16, 8)).toEqual([1, 2, 10, 11, 14, 15, 16, 0xff])
    expect(at(3828 + 18, 9)).toEqual([0xff, 0xff, ...[...'BANK B'].map((c) => c.charCodeAt(0)), 0xff])
    expect(diff(image.bytes, r.value.bytes)).toHaveLength(4 + 7 + 6)
    expect(settingsChanged(image, r.value)).toBe(true)
    expect(restoreSettings(r.value, image).bytes).toEqual(image.bytes)
  })

  it('limits bank names, DTMF memories and the password as the radio does', () => {
    const s = readSettingsEdit(image)
    const errors = (change: object) => Object.keys(validateSettings({ ...s, ...change }, s))
    expect(errors({ banks: s.banks.with(0, 'SEVENTH') })).toEqual(['banks.0'])
    expect(errors({ dtmf: s.dtmf.with(0, '1'.repeat(17)) })).toEqual(['dtmf.0'])
    expect(errors({ dtmf: s.dtmf.with(0, 'E') })).toEqual(['dtmf.0'])
    expect(errors({ password: '12345' })).toEqual(['password'])
    expect(errors({ password: '12-4' })).toEqual(['password'])
    expect([...'aDe#-'].map(dtmfCharacter)).toEqual(['A', 'D', null, '#', '-'])
  })

  it('refuses to switch on an empty password', () => {
    const s = readSettingsEdit(image)
    const off = { ...s, menu: { ...s.menu, passwordOn: 0 } }
    expect(validateSettings(s, off).password).toBeDefined()
    expect(validateSettings({ ...s, password: '1234' }, off).password).toBeUndefined()
    // As read from the radio, it does not stop the other settings from being saved.
    expect(validateSettings(s, s).password).toBeUndefined()
  })

  it('changes one bit of a shared byte', () => {
    const s = readSettingsEdit(image)
    const before = image.bytes[1088 + 158] ?? 0
    const r = writeSettings(image, { ...s, menu: { ...s.menu, sqlExpansion: s.menu.sqlExpansion === 1 ? 0 : 1 } })
    if (!r.ok) throw new Error(r.error.key)
    expect((r.value.bytes[1088 + 158] ?? 0) ^ before).toBe(0x02)
  })

  it('refuses invalid values', () => {
    const s = readSettingsEdit(image)
    expect(validateSettings({ ...s, callsign: '/N0CALL' }, s).callsign).toBeDefined()
    expect(validateSettings({ ...s, menu: { ...s.menu, pagerRx1: 60 } }, s)['menu.pagerRx1']).toEqual({ key: 'error.range', values: { min: 1, max: 50 } })
    expect(validateSettings({ ...s, menu: { ...s.menu, micGain: 9 } }, s)['menu.micGain']).toBeDefined()
  })
})
