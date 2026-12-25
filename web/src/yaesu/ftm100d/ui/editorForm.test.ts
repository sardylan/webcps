import { describe, expect, it } from 'vitest'
import type { ChannelEdit } from '../codec/channel'
import { editOfForm, fitName, formOf } from './editorForm'

const edit: ChannelEdit = {
  enabled: true,
  name: 'RPT-1',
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

describe('fitName', () => {
  it('keeps letters, digits, "-" and space, up to 8 characters', () => {
    const typed = (text: string) => fitName(text, text.length).text
    expect(typed('RPT-1-a b')).toBe('RPT-1-a ')
    expect(typed('a/b.c!è_9')).toBe('abc9')
    expect(typed('\uFFFDAB')).toBe('AB')
    expect(typed('')).toBe('')
  })

  it('drops characters typed that are not allowed, keeping the caret in place', () => {
    expect(fitName('IR/0', 3)).toEqual({ text: 'IR0', caret: 2 })
    expect(fitName('IR0', 3)).toEqual({ text: 'IR0', caret: 3 })
  })

  it('keeps as much pasted text as fits, never the text after the caret', () => {
    // "AB1" then "/ABCDEFG" pasted in the middle of "AB1|-N".
    expect(fitName('AB1/ABCDEFG-N', 11)).toEqual({ text: 'AB1ABC-N', caret: 6 })
    // A full name: a 9th character typed is refused.
    expect(fitName('AB1CDE-NX', 9)).toEqual({ text: 'AB1CDE-N', caret: 8 })
    expect(fitName('AB1XCDE-N', 4)).toEqual({ text: 'AB1CDE-N', caret: 3 })
  })
})

describe('editor form', () => {
  it('shows an edit as text and reads it back', () => {
    const form = formOf(edit)
    expect(form).toMatchObject({ rx: '145.6250', offset: '0.60', tx: '145.6250' })
    expect(editOfForm(form, 'RPT-1')).toEqual({ ok: true, edit })
  })

  it('reports fields that cannot be parsed or are invalid', () => {
    const r = editOfForm({ ...formOf(edit), rx: 'x', offset: '0.07', name: 'a/b' }, 'RPT-1')
    expect(r.ok).toBe(false)
    expect(!r.ok && Object.keys(r.errors).sort()).toEqual(['name', 'offsetHz', 'rxHz'])
  })

  it('reads the TX frequency only for split channels', () => {
    const split = editOfForm({ ...formOf(edit), duplex: 'split', tx: '435.1650' }, 'RPT-1')
    expect(split.ok && split.edit.txHz).toBe(435_165_000)
    const simplex = editOfForm({ ...formOf(edit), duplex: 'simplex', tx: 'garbage' }, 'RPT-1')
    expect(simplex.ok).toBe(true)
  })
})
