import { useEffect, useRef, useState } from 'react'
import { formatMhz, parseMhz, parseMhzFrom } from '../../../codec/frequency'
import { message, ok, type Label, type Message } from '../../../codec/result'
import { textOf, tr } from '../../../i18n'
import { filteredInput, fitDecimal, fitShift, fitText } from '../../../ui/fields'
import type { ChannelDialogProps } from '../../../ui/model'
import {
  CHANNEL_TYPES,
  readChannel,
  TONE_KINDS,
  TX_POLICIES,
  validateChannel,
  writeChannel,
  type Channel,
  type ChannelType,
  type Tone,
} from '../codec/channel'
import { readContacts } from '../codec/contact'
import type { Gd88Image } from '../codec/image'
import { readListNames, RX_GROUPS, SCAN_LISTS } from '../codec/lists'
import { NAME_LENGTH } from '../codec/name'
import { DCS, TONES_HZ } from '../codec/tables'
import { placeOf } from './slots'

const nameCharacter = (c: string): string | null => (/^[ -~]$/.test(c) ? c : null)
const COLOR_CODES: ReadonlyMap<number, Label> = new Map(Array.from({ length: 16 }, (_, i): [number, Label] => [i, String(i)]))
const TIME_SLOTS: ReadonlyMap<number, Label> = new Map([[1, '1'], [2, '2']])
const CTCSS_LABELS: ReadonlyMap<number, Label> = new Map(TONES_HZ.map((hz, i): [number, Label] => [i, `${hz.toFixed(1)} Hz`]))
const DCS_LABELS: ReadonlyMap<number, Label> = new Map(DCS.map((code, i): [number, Label] => [i, code]))

type NumberKey = 'rxColorCode' | 'txColorCode' | 'rxSlot' | 'txSlot' | 'txPolicyCode' | 'contactId' | 'rxGroup' | 'scanList'

/** The GD-88's channel dialog: the fields of the record that can be edited. */
export function ChannelEditor({ image, slot, changed, onSave, onRevert, onClose }: ChannelDialogProps<Gd88Image>) {
  const { zone, index } = placeOf(slot)
  const stored = readChannel(image, zone, index)
  const dialog = useRef<HTMLDialogElement>(null)
  const [form, setForm] = useState(() => ({ ...stored, rx: formatMhz(stored.rxHz), tx: formatMhz(stored.txHz) }))
  const [errors, setErrors] = useState<Partial<Record<string, Message>>>({})

  useEffect(() => {
    dialog.current?.showModal()
  }, [])

  const set = (change: Partial<typeof form>) => setForm((f) => ({ ...f, ...change }))

  // A frequency not retyped is kept as stored, also when it has more digits than shown.
  const readRx = () => (form.rx === formatMhz(stored.rxHz) ? ok(stored.rxHz) : parseMhz(form.rx))
  const readTx = () => {
    const rxHz = readRx()
    return form.tx === formatMhz(stored.txHz) ? ok(stored.txHz) : parseMhzFrom(form.tx, rxHz.ok ? rxHz.value : Number.NaN)
  }

  /** Replaces a shift typed as the TX frequency with the frequency it gives. */
  const applyShift = () => {
    const txHz = readTx()
    if (/^[+-]/.test(form.tx) && txHz.ok) {
      set({ tx: formatMhz(txHz.value) })
    }
  }

  const save = () => {
    applyShift()
    const { rx: _rx, tx: _tx, ...rest } = form
    const rxHz = readRx()
    const txHz = readTx()
    const channel: Channel = { ...rest, rxHz: rxHz.ok ? rxHz.value : 0, txHz: txHz.ok ? txHz.value : 0 }
    const found = {
      ...validateChannel(image, channel, stored),
      ...(!rxHz.ok && { rxHz: rxHz.error }),
      ...(!txHz.ok && { txHz: txHz.error }),
    }
    const result = Object.keys(found).length === 0 ? writeChannel(image, zone, index, channel) : null
    if (result?.ok) {
      onSave(result.value)
    } else {
      setErrors(result ? { form: result.error } : found)
    }
  }

  const fieldError = (key: string) =>
    errors[key] && (
      <span className="field-error" role="alert">
        {textOf(errors[key])}
      </span>
    )

  /** The known values, and the current one when it is not among them. */
  const options = (known: ReadonlyMap<number, Label>, current: number, unknown: Label = message('value.codeAsRead', { code: current })) =>
    [...(known.has(current) ? [] : ([[current, unknown]] as const)), ...known].map(([code, label]) => (
      <option key={code} value={code}>
        {textOf(label)}
      </option>
    ))

  const numberSelect = (key: NumberKey, label: string, known: ReadonlyMap<number, Label>, unknown?: Label) => (
    <label>
      {label}
      <select value={form[key]} onChange={(e) => set({ [key]: Number(e.target.value) })}>
        {options(known, form[key], unknown)}
      </select>
      {fieldError(key)}
    </label>
  )

  /** A list a channel refers to by number, with "none" first. */
  const listSelect = (key: 'contactId' | 'rxGroup' | 'scanList', label: string, names: Iterable<[number, string]>) =>
    numberSelect(
      key,
      label,
      new Map<number, Label>([[0, message('value.none')], ...names]),
      message('radioddity/gd88:channel.number', { number: form[key] }),
    )

  const toneSelects = (key: 'rxTone' | 'txTone', kindLabel: string, codeLabel: string) => {
    const { kind, index: code } = form[key]
    return (
      <>
        <label>
          {kindLabel}
          <select value={kind} onChange={(e) => set({ [key]: { kind: e.target.value as Tone['kind'], index: 0 } })}>
            {TONE_KINDS.map((k) => (
              <option key={k} value={k}>
                {tr(`radioddity/gd88:tone.${k}`)}
              </option>
            ))}
          </select>
        </label>
        {kind !== 'off' && (
          <label>
            {codeLabel}
            <select value={code} onChange={(e) => set({ [key]: { kind, index: Number(e.target.value) } })}>
              {options(kind === 'ctcss' ? CTCSS_LABELS : DCS_LABELS, code)}
            </select>
            {fieldError(key)}
          </label>
        )}
      </>
    )
  }

  const check = (key: 'rxOnly' | 'doubleSlot', label: string, title?: string) => (
    <label className="check" title={title}>
      <input type="checkbox" checked={form[key]} onChange={(e) => set({ [key]: e.target.checked })} />
      {label}
    </label>
  )

  return (
    <dialog ref={dialog} className="editor" onClose={onClose} aria-labelledby="editor-title">
      <form
        method="dialog"
        onSubmit={(e) => {
          e.preventDefault()
          save()
        }}
      >
        <header>
          <h2 id="editor-title">{`${zone + 1}-${index + 1}`}</h2>
          {changed && <span className="badge">{tr('channel.changed')}</span>}
        </header>

        <div className="fields">
          <label>
            {tr('channel.name')}
            <input
              value={form.name}
              onChange={filteredInput((value, caret) => fitText(value, caret, nameCharacter, NAME_LENGTH), (name) => set({ name }))}
              spellCheck={false}
              autoComplete="off"
              autoFocus
            />
            <span className="hint">{tr('radioddity/gd88:channel.nameHint', { max: NAME_LENGTH })}</span>
            {fieldError('name')}
          </label>
          <label>
            {tr('radioddity/gd88:channel.type')}
            <select value={form.type} onChange={(e) => set({ type: e.target.value as ChannelType })}>
              {CHANNEL_TYPES.map((type) => (
                <option key={type} value={type}>
                  {tr(`radioddity/gd88:type.${type}`)}
                </option>
              ))}
            </select>
          </label>
          <label>
            {tr('channel.rx')}
            <input value={form.rx} inputMode="decimal" onChange={filteredInput(fitDecimal, (rx) => set({ rx }))} />
            {fieldError('rxHz')}
          </label>
          <label>
            {tr('channel.tx')}
            {/* No inputMode: the decimal keyboard of some phones has no + and -. */}
            <input value={form.tx} onChange={filteredInput(fitShift, (tx) => set({ tx }))} onBlur={applyShift} autoComplete="off" />
            <span className="hint">{tr('radioddity/gd88:channel.shiftHint')}</span>
            {fieldError('txHz')}
          </label>
          <label>
            {tr('channel.power')}
            <select value={form.highPower ? 'high' : 'low'} onChange={(e) => set({ highPower: e.target.value === 'high' })}>
              <option value="high">{tr('radioddity/gd88:power.high')}</option>
              <option value="low">{tr('radioddity/gd88:power.low')}</option>
            </select>
          </label>
          {check('rxOnly', tr('radioddity/gd88:channel.rxOnly'))}

          {form.type !== 'digital' && (
            <>
              <label>
                {tr('radioddity/gd88:channel.bandwidth')}
                <select value={form.wide ? '25' : '12.5'} onChange={(e) => set({ wide: e.target.value === '25' })}>
                  {['12.5', '25'].map((khz) => (
                    <option key={khz} value={khz}>{`${khz} kHz`}</option>
                  ))}
                </select>
              </label>
              {toneSelects('rxTone', tr('radioddity/gd88:channel.rxTone'), tr('radioddity/gd88:channel.rxCode'))}
              {toneSelects('txTone', tr('radioddity/gd88:channel.txTone'), tr('radioddity/gd88:channel.txCode'))}
            </>
          )}

          {form.type !== 'analog' && (
            <>
              {listSelect('contactId', tr('radioddity/gd88:channel.contact'), readContacts(image).map((c): [number, string] => [c.id, `${c.name} (${c.dmrId})`]))}
              {listSelect('rxGroup', tr('radioddity/gd88:channel.rxGroup'), readListNames(image, RX_GROUPS))}
              {numberSelect('rxColorCode', tr('radioddity/gd88:channel.rxColorCode'), COLOR_CODES)}
              {numberSelect('txColorCode', tr('radioddity/gd88:channel.txColorCode'), COLOR_CODES)}
              {check('doubleSlot', tr('radioddity/gd88:channel.doubleSlot'), tr('radioddity/gd88:channel.doubleSlotTitle'))}
              {numberSelect('rxSlot', tr('radioddity/gd88:channel.rxSlot'), TIME_SLOTS)}
              {numberSelect('txSlot', tr('radioddity/gd88:channel.txSlot'), TIME_SLOTS)}
              {numberSelect(
                'txPolicyCode',
                tr('radioddity/gd88:channel.policy'),
                new Map([...TX_POLICIES].map(([code, policy]) => [code, message(`radioddity/gd88:policy.${policy}`)])),
              )}
            </>
          )}
          {listSelect('scanList', tr('radioddity/gd88:channel.scanList'), readListNames(image, SCAN_LISTS))}
        </div>

        <p className="hint">{tr('radioddity/gd88:channel.kept')}</p>
        {fieldError('form')}

        <footer>
          <div className="secondary">
            {changed && (
              <button type="button" onClick={onRevert}>
                {tr('channel.revert')}
              </button>
            )}
          </div>
          <button type="button" onClick={() => dialog.current?.close()}>
            {tr('channel.cancel')}
          </button>
          <button type="submit" className="primary">
            {tr('channel.save')}
          </button>
        </footer>
      </form>
    </dialog>
  )
}
