import { useEffect, useRef, useState, type ChangeEvent } from 'react'
import { flushSync } from 'react-dom'
import { editOf, readChannel, setEnabled, slotLabel, validateEdit, writeChannel, type ChannelEdit, type Duplex } from '../../codec/ft70d/channel'
import { NAME_CHARACTERS, NAME_LENGTH, nameCharacter } from '../../codec/ft70d/charset'
import type { Ft70Image } from '../../codec/ft70d/image'
import {
  CTCSS_TONES_HZ,
  DCS_CODES,
  DCS_POLARITIES,
  DCS_SQUELCH,
  DIGITAL_MODES,
  formatPrTone,
  MODES,
  POWERS,
  PR_FREQ_SQUELCH,
  PR_TONE_CODES,
  RF_SQUELCH,
  SKIPS,
  SQUELCH_TYPES,
  STEPS,
  TONE_SQUELCH,
  type Digital,
} from '../../codec/ft70d/tables'
import { formatMhz, parseMhz } from '../../codec/frequency'
import { fitDecimal, type Fitted } from '../fields'
import type { ChannelDialogProps } from '../model'

const DUPLEX_LABELS: Record<Duplex, string> = {
  simplex: 'Simplex',
  minus: '− shift',
  plus: '+ shift',
  split: 'Split (separate TX)',
}

/** The form: frequencies as typed, everything else as stored. */
interface Form extends Omit<ChannelEdit, 'rxHz' | 'offsetHz' | 'txHz'> {
  enabled: boolean
  rx: string
  offset: string
  tx: string
}

const formOf = (edit: ChannelEdit, enabled: boolean): Form => ({
  ...edit,
  enabled,
  rx: formatMhz(edit.rxHz),
  offset: (edit.offsetHz / 1_000_000).toFixed(3),
  tx: formatMhz(edit.txHz),
})

/** Keeps the characters the radio can show (lower case is upper-cased), up to the name length. */
const fitName = (value: string, caret: number): Fitted => {
  const keep = (text: string) => [...text].map(nameCharacter).filter((c): c is string => c !== null)
  const before = keep(value.slice(0, caret))
  const after = keep(value.slice(caret)).slice(0, NAME_LENGTH)
  const kept = before.slice(0, Math.max(0, NAME_LENGTH - after.length))
  return { text: [...kept, ...after].join(''), caret: kept.join('').length }
}

/** Options of a select: the known codes, plus the current code when it is not one of them. */
const codeOptions = (known: ReadonlyMap<number, string>, current: number) =>
  [...(known.has(current) ? [] : [current]), ...known.keys()].map((code) => (
    <option key={code} value={code}>
      {known.get(code) ?? `code ${code} (as read)`}
    </option>
  ))

/** The FT-70D's channel dialog: every field of the record whose meaning is known. */
export function ChannelEditor({ image, slot, changed, onSave, onRevert, onClose }: ChannelDialogProps<Ft70Image>) {
  const channel = readChannel(image, slot)
  const original = editOf(channel)
  const dialog = useRef<HTMLDialogElement>(null)
  const [form, setForm] = useState<Form>(() => formOf(original, channel.used))
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [blocked, setBlocked] = useState(false)

  useEffect(() => {
    dialog.current?.showModal()
  }, [])

  const set = <K extends keyof Form>(key: K, value: Form[K]) => setForm((f) => ({ ...f, [key]: value }))

  const filtered =
    (key: 'name' | 'rx' | 'offset' | 'tx', fit: (value: string, caret: number) => Fitted, onDrop?: (dropped: boolean) => void) =>
    (e: ChangeEvent<HTMLInputElement>) => {
      const input = e.target
      const fitted = fit(input.value, input.selectionStart ?? input.value.length)
      if (fitted.text === input.value) {
        onDrop?.(false)
        set(key, fitted.text)
        return
      }
      flushSync(() => {
        onDrop?.(true)
        set(key, fitted.text)
      })
      input.setSelectionRange(fitted.caret, fitted.caret)
    }

  const save = () => {
    const rx = parseMhz(form.rx)
    const offset = form.duplex === 'minus' || form.duplex === 'plus' ? parseMhz(form.offset) : { ok: true as const, value: original.offsetHz }
    const tx = form.duplex === 'split' ? parseMhz(form.tx) : { ok: true as const, value: original.txHz }
    const { enabled, rx: _rx, offset: _offset, tx: _tx, ...rest } = form
    const edit: ChannelEdit = { ...rest, rxHz: rx.ok ? rx.value : 0, offsetHz: offset.ok ? offset.value : 0, txHz: tx.ok ? tx.value : 0 }
    const found: Record<string, string> = {
      ...(channel.valid ? validateEdit(edit, original) : validateEdit(edit)),
      ...(rx.ok ? {} : { rxHz: rx.error }),
      ...(offset.ok ? {} : { offsetHz: offset.error }),
      ...(tx.ok ? {} : { txHz: tx.error }),
    } as Record<string, string>
    if (Object.keys(found).length > 0) {
      setErrors(found)
      return
    }
    const r = writeChannel(image, slot, edit)
    if (!r.ok) {
      setErrors({ form: r.error })
      return
    }
    onSave(enabled || !channel.switchable ? r.value : setEnabled(r.value, slot, false))
  }

  const fieldError = (key: string) =>
    errors[key] === undefined ? null : (
      <span className="field-error" role="alert">
        {errors[key]}
      </span>
    )

  const numberSelect = (key: keyof Form & ('stepCode' | 'modeCode' | 'powerCode' | 'skipCode' | 'squelchCode' | 'dcsPolarity' | 'rfSquelch'), label: string, table: ReadonlyMap<number, string>) => (
    <label>
      {label}
      <select value={form[key]} onChange={(e) => set(key, Number(e.target.value))}>
        {codeOptions(table, form[key])}
      </select>
      {fieldError(key)}
    </label>
  )

  const usesTone = TONE_SQUELCH.has(form.squelchCode)
  const usesDcs = DCS_SQUELCH.has(form.squelchCode)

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
          <h2 id="editor-title">{slotLabel(slot)}</h2>
          {channel.switchable && (
            <label className="switch">
              <input type="checkbox" checked={form.enabled} onChange={(e) => set('enabled', e.target.checked)} />
              Enabled
            </label>
          )}
          {changed && <span className="badge">changed</span>}
        </header>

        {!channel.valid && <p className="hint">This slot was never written: it starts from the radio's default memory.</p>}

        <div className="fields">
          <label>
            Name
            <input
              value={form.name}
              onChange={filtered('name', fitName, setBlocked)}
              spellCheck={false}
              autoComplete="off"
              aria-describedby="name-info"
              autoFocus
            />
            <span className={`hint name-info${blocked ? ' blocked' : ''}`} id="name-info" aria-live="polite">
              <span title={NAME_CHARACTERS}>Up to {NAME_LENGTH} characters: A–Z, 0–9, space and some symbols.</span>
              <span className="counter">
                {[...form.name].length}/{NAME_LENGTH}
              </span>
            </span>
            {!channel.nameExact && form.name === original.name && (
              <span className="hint">holds characters this editor cannot show; kept as is unless retyped</span>
            )}
            {fieldError('name')}
          </label>

          <label className="check">
            <input type="checkbox" checked={form.showName} onChange={(e) => set('showName', e.target.checked)} />
            Show the name instead of the frequency
          </label>

          <label>
            RX frequency (MHz)
            <input value={form.rx} inputMode="decimal" onChange={filtered('rx', fitDecimal)} />
            {fieldError('rxHz')}
          </label>

          {numberSelect('stepCode', 'Step', STEPS)}

          <label>
            Shift
            <select value={form.duplex} onChange={(e) => set('duplex', e.target.value as Duplex)}>
              {(Object.keys(DUPLEX_LABELS) as Duplex[]).map((d) => (
                <option key={d} value={d}>
                  {DUPLEX_LABELS[d]}
                </option>
              ))}
            </select>
          </label>

          {(form.duplex === 'minus' || form.duplex === 'plus') && (
            <label>
              Offset (MHz)
              <input value={form.offset} inputMode="decimal" onChange={filtered('offset', fitDecimal)} />
              {fieldError('offsetHz')}
            </label>
          )}

          {form.duplex === 'split' && (
            <label>
              TX frequency (MHz)
              <input value={form.tx} inputMode="decimal" onChange={filtered('tx', fitDecimal)} />
              {fieldError('txHz')}
            </label>
          )}

          <label>
            Digital mode
            <select value={form.digital} onChange={(e) => set('digital', e.target.value as Digital)}>
              {[...DIGITAL_MODES].map(([code, label]) => (
                <option key={code} value={code}>
                  {label}
                </option>
              ))}
            </select>
          </label>

          {numberSelect('modeCode', 'Analog mode', MODES)}

          <label className="check">
            <input type="checkbox" checked={form.narrow} onChange={(e) => set('narrow', e.target.checked)} />
            Narrow FM
          </label>

          {numberSelect('squelchCode', 'Squelch type', SQUELCH_TYPES)}

          {usesTone && (
            <label>
              CTCSS tone
              <select value={form.toneIndex} onChange={(e) => set('toneIndex', Number(e.target.value))}>
                {CTCSS_TONES_HZ.map((hz, i) => (
                  <option key={hz} value={i}>
                    {hz.toFixed(1)} Hz
                  </option>
                ))}
                {form.toneIndex >= CTCSS_TONES_HZ.length && <option value={form.toneIndex}>code {form.toneIndex} (as read)</option>}
              </select>
              {fieldError('toneIndex')}
            </label>
          )}

          {usesDcs && (
            <>
              <label>
                DCS code
                <select value={form.dcsIndex} onChange={(e) => set('dcsIndex', Number(e.target.value))}>
                  {DCS_CODES.map((code, i) => (
                    <option key={code} value={i}>
                      {code}
                    </option>
                  ))}
                  {form.dcsIndex >= DCS_CODES.length && <option value={form.dcsIndex}>code {form.dcsIndex} (as read)</option>}
                </select>
                {fieldError('dcsIndex')}
              </label>
              {numberSelect('dcsPolarity', 'DCS polarity', DCS_POLARITIES)}
            </>
          )}

          {form.squelchCode === PR_FREQ_SQUELCH && (
            <label>
              PR FREQ tone
              <select value={form.prToneCode} onChange={(e) => set('prToneCode', Number(e.target.value))}>
                {PR_TONE_CODES.map((code) => (
                  <option key={code} value={code}>
                    {formatPrTone(code)}
                  </option>
                ))}
                {!PR_TONE_CODES.includes(form.prToneCode) && <option value={form.prToneCode}>{formatPrTone(form.prToneCode)}</option>}
              </select>
              {fieldError('prToneCode')}
            </label>
          )}

          {numberSelect('rfSquelch', 'RF squelch', RF_SQUELCH)}
          {numberSelect('powerCode', 'TX power', POWERS)}
          {channel.switchable && numberSelect('skipCode', 'Scan skip', SKIPS)}

          <label className="check">
            <input type="checkbox" checked={form.attenuator} onChange={(e) => set('attenuator', e.target.checked)} />
            Attenuator
          </label>

          <label
            className="check"
            title="Shifts the radio's CPU clock on this channel, to move an internal spurious signal off the receive frequency"
          >
            <input type="checkbox" checked={form.clockShift} onChange={(e) => set('clockShift', e.target.checked)} />
            Clock shift
          </label>
        </div>

        <details className="raw">
          <summary>Record bytes</summary>
          <code>{[...channel.record].map((b) => b.toString(16).padStart(2, '0')).join(' ')}</code>
          <p>
            Bits not decoded yet (vibration, bell, automatic mode and step) are kept as they are in the file. Bank
            membership is kept as read.
          </p>
        </details>

        {fieldError('form')}

        <footer>
          <div className="secondary">
            {changed && (
              <button type="button" onClick={onRevert}>
                Revert to loaded
              </button>
            )}
          </div>
          <button type="button" onClick={() => dialog.current?.close()}>
            Cancel
          </button>
          <button type="submit" className="primary">
            Save
          </button>
        </footer>
      </form>
    </dialog>
  )
}
