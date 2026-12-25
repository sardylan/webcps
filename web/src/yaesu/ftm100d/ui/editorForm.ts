// The editor's form: text fields as typed, turned into a channel edit when saved.

import { validateEdit, type ChannelEdit, type EditErrors } from '../codec/channel'
import { NAME_CHARACTERS, NAME_LENGTH } from '../codec/charset'
import { formatMhz, parseMhz } from '../codec/frequency'
import type { Duplex } from '../../../codec/duplex'
import { ok } from '../../../codec/result'
import { fitText, type Fitted } from '../../../ui/fields'

export interface Form {
  enabled: boolean
  name: string
  rx: string
  duplex: Duplex
  offset: string
  tx: string
  toneIndex: number
  squelchCode: number
  dcsIndex: number
  clockShift: boolean
  prToneCode: number
  powerCode: number
  skipCode: number
  stepCode: number
  modeCode: number
}

export const formOf = (edit: ChannelEdit): Form => ({
  enabled: edit.enabled,
  name: edit.name,
  rx: formatMhz(edit.rxHz),
  duplex: edit.duplex,
  offset: (edit.offsetHz / 1_000_000).toFixed(2),
  tx: formatMhz(edit.txHz),
  toneIndex: edit.toneIndex,
  squelchCode: edit.squelchCode,
  dcsIndex: edit.dcsIndex,
  clockShift: edit.clockShift,
  prToneCode: edit.prToneCode,
  powerCode: edit.powerCode,
  skipCode: edit.skipCode,
  stepCode: edit.stepCode,
  modeCode: edit.modeCode,
})

/** Keeps the characters a name may hold, up to the name length (fitText in ui/fields.ts). */
export const fitName = (value: string, caret: number): Fitted =>
  fitText(value, caret, (c) => (NAME_CHARACTERS.includes(c) ? c : null), NAME_LENGTH)

export type FormResult = { ok: true; edit: ChannelEdit } | { ok: false; errors: EditErrors }

/** Turns the form into an edit, or the errors to show next to each field. */
export const editOfForm = (form: Form, keptName: string | undefined): FormResult => {
  const rx = parseMhz(form.rx)
  // Fields hidden for the chosen shift are not read: they cannot hold errors.
  const tx = form.duplex === 'split' ? parseMhz(form.tx) : ok(rx.ok ? rx.value : 0)
  const offset = form.duplex === 'minus' || form.duplex === 'plus' ? parseMhz(form.offset) : ok(0)
  const edit: ChannelEdit = {
    enabled: form.enabled,
    name: form.name,
    rxHz: rx.ok ? rx.value : 0,
    duplex: form.duplex,
    offsetHz: offset.ok ? offset.value : 0,
    txHz: tx.ok ? tx.value : 0,
    toneIndex: form.toneIndex,
    squelchCode: form.squelchCode,
    dcsIndex: form.dcsIndex,
    clockShift: form.clockShift,
    prToneCode: form.prToneCode,
    powerCode: form.powerCode,
    skipCode: form.skipCode,
    stepCode: form.stepCode,
    modeCode: form.modeCode,
  }
  const errors: EditErrors = {
    ...validateEdit(edit, keptName),
    ...(rx.ok ? {} : { rxHz: rx.error }),
    ...(tx.ok ? {} : { txHz: tx.error }),
    ...(offset.ok ? {} : { offsetHz: offset.error }),
  }
  return Object.keys(errors).length === 0 ? { ok: true, edit } : { ok: false, errors }
}
