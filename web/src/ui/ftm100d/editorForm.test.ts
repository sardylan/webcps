import { describe, expect, it } from 'vitest'
import type { ChannelEdit } from '../../codec/ftm100d/channel'
import { editOfForm, filterName, fitDecimal, fitName, formOf } from './editorForm'

const edit: ChannelEdit = {
  enabled: true,
  name: 'IR0EO',
  rxHz: 145_625_000,
  duplex: 'minus',
  offsetHz: 600_000,
  txHz: 145_625_000,
  toneIndex: 12,
  squelchCode: 1,
  dcsIndex: 0,
  clockShift: false,
  prToneCode: 15,
  powerCode: 0,
  skipCode: 0,
  stepCode: 4,
  modeCode: 0,
}

describe('filterName', () => {
  it('keeps letters, digits, "-" and space, up to 8 characters', () => {
    expect(filterName('IR0EO-a b')).toBe('IR0EO-a ')
    expect(filterName('a/b.c!è_9')).toBe('abc9')
    expect(filterName('\uFFFDAB')).toBe('AB')
    expect(filterName('')).toBe('')
  })
})

describe('fitName', () => {
  it('drops characters typed that are not allowed, keeping the caret in place', () => {
    expect(fitName('IR/0', 3)).toEqual({ text: 'IR0', caret: 2 })
    expect(fitName('IR0', 3)).toEqual({ text: 'IR0', caret: 3 })
  })

  it('keeps as much pasted text as fits, never the text after the caret', () => {
    // "IS0" then "/ABCDEFG" pasted in the middle of "IS0|-N".
    expect(fitName('IS0/ABCDEFG-N', 11)).toEqual({ text: 'IS0ABC-N', caret: 6 })
    // A full name: a 9th character typed is refused.
    expect(fitName('IS0GVH-NX', 9)).toEqual({ text: 'IS0GVH-N', caret: 8 })
    expect(fitName('IS0XGVH-N', 4)).toEqual({ text: 'IS0GVH-N', caret: 3 })
  })
})

describe('fitDecimal', () => {
  it('keeps digits and one decimal point', () => {
    expect(fitDecimal('145.6500', 8)).toEqual({ text: '145.6500', caret: 8 })
    expect(fitDecimal('14a5.6', 3)).toEqual({ text: '145.6', caret: 2 })
    expect(fitDecimal('145.65.', 7)).toEqual({ text: '145.65', caret: 6 })
    expect(fitDecimal(' 145 MHz', 8)).toEqual({ text: '145', caret: 3 })
    expect(fitDecimal('-0.6', 4)).toEqual({ text: '0.6', caret: 3 })
  })

  it('turns a comma into the decimal point', () => {
    expect(fitDecimal('145,65', 6)).toEqual({ text: '145.65', caret: 6 })
    expect(fitDecimal('145.6,5', 6)).toEqual({ text: '145.65', caret: 5 })
  })
})

describe('editor form', () => {
  it('shows an edit as text and reads it back', () => {
    const form = formOf(edit)
    expect(form).toMatchObject({ rx: '145.6250', offset: '0.60', tx: '145.6250' })
    expect(editOfForm(form, 'IR0EO')).toEqual({ ok: true, edit })
  })

  it('reports fields that cannot be parsed or are invalid', () => {
    const r = editOfForm({ ...formOf(edit), rx: 'x', offset: '0.07', name: 'a/b' }, 'IR0EO')
    expect(r.ok).toBe(false)
    expect(!r.ok && Object.keys(r.errors).sort()).toEqual(['name', 'offsetHz', 'rxHz'])
  })

  it('reads the TX frequency only for split channels', () => {
    const split = editOfForm({ ...formOf(edit), duplex: 'split', tx: '435.1650' }, 'IR0EO')
    expect(split.ok && split.edit.txHz).toBe(435_165_000)
    const simplex = editOfForm({ ...formOf(edit), duplex: 'simplex', tx: 'garbage' }, 'IR0EO')
    expect(simplex.ok).toBe(true)
  })
})
