import { describe, expect, it } from 'vitest'
import {
  bandOf,
  editOf,
  isChanged,
  readChannel,
  readChannels,
  restoreChannel,
  slotLabel,
  SLOT_COUNT,
  setEnabled,
  validateEdit,
  writeChannel,
  type ChannelEdit,
} from './channel'
import { loadImage, type RadioImage } from './image'
import { fullBackup, memoryBackup, ODD_SLOT } from './sample.test-helper'

const load = (fileName: string, bytes: Uint8Array): RadioImage => {
  const r = loadImage(fileName, bytes)
  if (!r.ok) throw new Error(r.error.key)
  return r.value
}

const full = load('CLNFTM100D.dat', fullBackup())

const changedOffsets = (a: RadioImage, b: RadioImage): number[] =>
  [...a.bytes].flatMap((v, i) => (v === b.bytes[i] ? [] : [i]))

describe('slotLabel', () => {
  it('names memories and PMS slots of both sides', () => {
    expect(slotLabel(0)).toBe('A-1')
    expect(slotLabel(499)).toBe('A-500')
    expect(slotLabel(500)).toBe('A-LP1')
    expect(slotLabel(501)).toBe('A-UP1')
    expect(slotLabel(502)).toBe('A-LP2')
    expect(slotLabel(517)).toBe('A-UP9')
    expect(slotLabel(518)).toBe('B-1')
    expect(slotLabel(1034)).toBe('B-LP9')
    expect(slotLabel(1035)).toBe('B-UP9')
  })
})

describe('readChannel', () => {
  it('reads the sample channels', () => {
    const channels = readChannels(full)
    expect(channels).toHaveLength(SLOT_COUNT)
    expect(channels.filter((c) => c.used)).toHaveLength(11)

    const simp = readChannel(full, 518)
    expect(simp).toMatchObject({ used: true, name: 'Simp V1', rxHz: 145_550_000, duplex: 'simplex', band: 1 })

    const repeater = readChannel(full, 557)
    expect(repeater).toMatchObject({ name: 'RPT 1', rxHz: 145_625_000, duplex: 'minus', offsetHz: 600_000 })

    const sat = readChannel(full, 642)
    expect(sat).toMatchObject({
      name: 'SAT-1  1',
      rxHz: 145_900_000,
      duplex: 'split',
      txHz: 437_490_000,
      toneIndex: 22,
      squelchCode: 1,
      powerCode: 0,
      skipCode: 1,
      dcsIndex: 0,
    })
    expect(readChannel(full, 518)).toMatchObject({ powerCode: 2, squelchCode: 0, skipCode: 0 })

    expect(readChannel(full, 1).used).toBe(false)
  })

  it('reads the same channels from a memory backup', () => {
    const memory = load('MEMFTM100D.dat', memoryBackup())
    const strip = (slot: number) => {
      const { record, ...rest } = readChannel(memory, slot)
      return { ...rest, record: [...record] }
    }
    const stripFull = (slot: number) => {
      const { record, ...rest } = readChannel(full, slot)
      return { ...rest, record: [...record] }
    }
    ;[0, 518, 557, 642, ODD_SLOT, 1035].forEach((slot) => expect(strip(slot)).toEqual(stripFull(slot)))
  })
})

describe('writeChannel', () => {
  it('writes back an unchanged channel byte for byte', () => {
    readChannels(full)
      .filter((c) => c.used)
      .forEach((c) => {
        const r = writeChannel(full, c.slot, editOf(c))
        expect(r.ok && changedOffsets(full, r.value)).toEqual([])
      })
  })

  it('keeps the bits and the name it does not understand when another field changes', () => {
    const c = readChannel(full, ODD_SLOT)
    expect(c.nameExact).toBe(false)
    const r = writeChannel(full, ODD_SLOT, { ...editOf(c), powerCode: 1 })
    if (!r.ok) throw new Error(r.error.key)
    expect(changedOffsets(full, r.value)).toEqual([0x800 + ODD_SLOT * 16 + 9])
  })

  it('changes only the edited fields', () => {
    const c = readChannel(full, 557)
    const r = writeChannel(full, 557, { ...editOf(c), rxHz: 145_637_500, name: 'TEST' })
    if (!r.ok) throw new Error(r.error.key)
    const after = readChannel(r.value, 557)
    expect(after).toMatchObject({ name: 'TEST', rxHz: 145_637_500, duplex: 'minus', offsetHz: 600_000 })
    const record = 0x800 + 557 * 16
    const name = 0x48c0 + 557 * 8
    changedOffsets(full, r.value).forEach((o) =>
      expect((o >= record && o < record + 16) || (o >= name && o < name + 8)).toBe(true),
    )
  })

  it('opens a never-programmed slot as enabled, a disabled one as disabled', () => {
    expect(editOf(readChannel(full, 1)).enabled).toBe(true)
    expect(editOf(readChannel(setEnabled(full, 518, false), 518)).enabled).toBe(false)
  })

  it('saves a disabled channel without enabling it', () => {
    const disabled = setEnabled(full, 518, false)
    const r = writeChannel(disabled, 518, { ...editOf(readChannel(disabled, 518)), name: 'X' })
    expect(r.ok && readChannel(r.value, 518)).toMatchObject({ used: false, name: 'X' })
  })

  it('programs an empty slot and sets band, used and name flags', () => {
    const empty = readChannel(full, 1)
    const edit: ChannelEdit = {
      ...editOf(empty),
      name: 'NEW',
      rxHz: 433_500_000,
      duplex: 'split',
      txHz: 145_500_000,
      toneIndex: 8,
      squelchCode: 4,
      dcsIndex: 103,
      powerCode: 1,
      skipCode: 2,
    }
    const r = writeChannel(full, 1, edit)
    if (!r.ok) throw new Error(r.error.key)
    const c = readChannel(r.value, 1)
    expect(c).toMatchObject({
      used: true,
      band: 3,
      name: 'NEW',
      rxHz: 433_500_000,
      duplex: 'split',
      txHz: 145_500_000,
      toneIndex: 8,
      squelchCode: 4,
      dcsIndex: 103,
      powerCode: 1,
      skipCode: 2,
    })
    expect([c.record[0], c.record[5], c.record[9], c.record[10]]).toEqual([0xc3, 0x44, 0x48, 0x67])
    expect((c.record[11] ?? 0) & 0x80).toBe(0x80)
  })

  it('writes the fields of the record layout', () => {
    const c = readChannel(full, 557)
    const r = writeChannel(full, 557, {
      ...editOf(c),
      rxHz: 145_006_250,
      duplex: 'plus',
      offsetHz: 20_000_000,
      modeCode: 2,
      squelchCode: 9,
      stepCode: 1,
    })
    if (!r.ok) throw new Error(r.error.key)
    const after = readChannel(r.value, 557)
    expect(after).toMatchObject({ rxHz: 145_006_250, offsetHz: 20_000_000, modeCode: 2, squelchCode: 9, stepCode: 1 })
    expect([...after.record.subarray(1, 6)]).toEqual([0x23, 0xa1, 0x45, 0x00, 0x91])
    expect([after.record[12], after.record[13]]).toEqual([0x01, 0x90])
  })

  it('reads and writes the clock shift and the PR FREQ tone', () => {
    const c = readChannel(full, 557)
    // The sample keeps the defaults: no clock shift, PR FREQ tone 1500 Hz (stored 15).
    expect(c).toMatchObject({ clockShift: false, prToneCode: 15 })
    const r = writeChannel(full, 557, { ...editOf(c), squelchCode: 5, clockShift: true, prToneCode: 30 })
    if (!r.ok) throw new Error(r.error.key)
    const after = readChannel(r.value, 557)
    expect(after).toMatchObject({ squelchCode: 5, clockShift: true, prToneCode: 30, dcsIndex: c.dcsIndex })
    expect(after.record[10]).toBe(0x80 | c.dcsIndex)
    // Name-present flag kept with the name, bits 6-5 as read, the tone in bits 4-0.
    expect(after.record[11]).toBe(((c.record[11] ?? 0) & 0xe0) | 30)
    expect(writeChannel(full, 557, { ...editOf(c), prToneCode: 32 }).ok).toBe(false)
  })

  it('clears the TX frequency when a split channel becomes simplex', () => {
    const c = readChannel(full, 642)
    const r = writeChannel(full, 642, { ...editOf(c), duplex: 'simplex' })
    if (!r.ok) throw new Error(r.error.key)
    expect([...readChannel(r.value, 642).record.subarray(6, 9)]).toEqual([0, 0, 0])
  })

  it('refuses invalid values and leaves nothing written', () => {
    const c = readChannel(full, 557)
    expect(writeChannel(full, 557, { ...editOf(c), dcsIndex: 104 }).ok).toBe(false)
    expect(writeChannel(full, 557, { ...editOf(c), powerCode: 4 }).ok).toBe(false)
    expect(writeChannel(full, 557, { ...editOf(c), rxHz: 50_000_000 }).ok).toBe(false)
    expect(writeChannel(full, 557, { ...editOf(c), name: 'TOO-LONG-NAME' }).ok).toBe(false)
  })
})

describe('validateEdit', () => {
  const base = editOf(readChannel(full, 557))

  it('accepts a valid edit', () => {
    expect(validateEdit(base)).toEqual({})
  })

  it('reports each invalid field', () => {
    expect(
      validateEdit({
        ...base,
        name: '!!!',
        rxHz: 1,
        offsetHz: 70_000,
        toneIndex: 50,
        stepCode: 12,
        modeCode: 5,
      }),
    ).toEqual({
      name: expect.objectContaining({ key: expect.any(String) }),
      rxHz: expect.objectContaining({ key: expect.any(String) }),
      offsetHz: expect.objectContaining({ key: expect.any(String) }),
      toneIndex: expect.objectContaining({ key: expect.any(String) }),
      stepCode: expect.objectContaining({ key: expect.any(String) }),
      modeCode: expect.objectContaining({ key: expect.any(String) }),
    })
    expect(validateEdit({ ...base, duplex: 'split', txHz: 3 })).toEqual({ txHz: expect.objectContaining({ key: expect.any(String) }) })
  })

  it('accepts a kept name it could not write', () => {
    expect(validateEdit({ ...base, name: 'A�' }, 'A�')).toEqual({})
  })
})

describe('bandOf', () => {
  it('maps frequencies to band codes', () => {
    expect([119_275_000, 145_000_000, 311_110_000, 433_000_000, 555_555_000].map(bandOf)).toEqual([0, 1, 2, 3, 4])
  })
})

describe('setEnabled, restoreChannel, isChanged', () => {
  it('disables a channel keeping its data, and enables it back unchanged', () => {
    const disabled = setEnabled(full, 518, false)
    const c = readChannel(disabled, 518)
    expect(c).toMatchObject({ used: false, name: 'Simp V1', rxHz: 145_550_000 })
    expect(changedOffsets(full, disabled)).toEqual([0x800 + 518 * 16])
    expect(isChanged(full, disabled, 518)).toBe(true)
    expect(isChanged(full, disabled, 519)).toBe(false)
    expect(changedOffsets(full, setEnabled(disabled, 518, true))).toEqual([])
  })

  it('enables any slot, memory 1 and PMS included', () => {
    ;[0, 500, 1035].forEach((slot) => {
      const toggled = setEnabled(full, slot, !readChannel(full, slot).used)
      expect(readChannel(toggled, slot).used).toBe(!readChannel(full, slot).used)
    })
  })

  it('restores a channel from the loaded image', () => {
    const edited = setEnabled(full, 518, false)
    expect(changedOffsets(full, restoreChannel(edited, full, 518))).toEqual([])
  })
})
