import { useEffect, useRef, useState, type ChangeEvent } from 'react'
import { flushSync } from 'react-dom'
import { editOf, slotLabel, type Channel, type ChannelEdit, type Duplex } from '../../codec/ftm100d/channel'
import { NAME_LENGTH } from '../../codec/ftm100d/charset'
import {
  CTCSS_TONES_HZ,
  DCS_CODES,
  formatMode,
  formatPower,
  formatPrTone,
  formatSkip,
  formatSquelch,
  formatStep,
  MODES,
  POWERS,
  PR_TONE_CODES,
  SKIPS,
  SQUELCH_TYPES,
  STEPS,
} from '../../codec/ftm100d/tables'
import { editOfForm, fitDecimal, fitName, formOf, type Fitted, type Form } from './editorForm'

/** Squelch type that uses the PR FREQ tone (SQUELCH_TYPES). */
const PR_FREQ = 5

interface Props {
  channel: Channel
  changed: boolean
  onSave: (edit: ChannelEdit) => string | null
  onRevert: () => void
  onClose: () => void
}

const DUPLEX_LABELS: Record<Duplex, string> = {
  simplex: 'Simplex',
  minus: '− shift',
  plus: '+ shift',
  split: 'Split (separate TX)',
}

/** Options of a select: the known codes, plus the current code when it is not one of them. */
const codeOptions = (known: ReadonlyMap<number, string>, current: number, format: (c: number) => string) =>
  [...(known.has(current) ? [] : [current]), ...known.keys()].map((code) => (
    <option key={code} value={code}>
      {format(code)}
    </option>
  ))

export function ChannelEditor({ channel, changed, onSave, onRevert, onClose }: Props) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [form, setForm] = useState<Form>(() => formOf(editOf(channel)))
  const [errors, setErrors] = useState<Record<string, string>>({})
  /** True after a keystroke or paste whose characters were dropped, until the next clean one. */
  const [blocked, setBlocked] = useState(false)
  const keptName = channel.name

  useEffect(() => {
    dialog.current?.showModal()
  }, [])

  const set = <K extends keyof Form>(key: K, value: Form[K]) => setForm((f) => ({ ...f, [key]: value }))

  /**
   * Change handler of a text field that drops what it may not hold as it is typed or pasted;
   * the caret stays after what was kept. Reports whether something was dropped.
   */
  const filtered =
    (
      key: 'name' | 'rx' | 'offset' | 'tx',
      fit: (value: string, caret: number) => Fitted,
      onDrop?: (dropped: boolean) => void,
    ) =>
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
    const result = editOfForm(form, keptName)
    if (!result.ok) {
      setErrors(result.errors)
      return
    }
    const problem = onSave(result.edit)
    setErrors(problem === null ? {} : { form: problem })
  }

  const fieldError = (key: string) =>
    errors[key] === undefined ? null : (
      <span className="field-error" role="alert">
        {errors[key]}
      </span>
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
          <h2 id="editor-title">{slotLabel(channel.slot)}</h2>
          <label className="switch">
            <input type="checkbox" checked={form.enabled} onChange={(e) => set('enabled', e.target.checked)} />
            Enabled
          </label>
          {changed && <span className="badge">changed</span>}
        </header>

        <div className="fields">
          <label>
            Name
            <input
              value={form.name}
              // Characters the radio cannot store, and what goes past 8 characters, are dropped.
              // (No maxLength: the browser would cut a paste before the filter runs.)
              onChange={filtered('name', fitName, setBlocked)}
              spellCheck={false}
              autoComplete="off"
              aria-describedby="name-info"
              autoFocus
            />
            <span className={`hint name-info${blocked ? ' blocked' : ''}`} id="name-info" aria-live="polite">
              <span>Up to {NAME_LENGTH} characters: A–Z, a–z, 0–9, "-" and space.</span>
              <span className="counter">
                {[...form.name].length}/{NAME_LENGTH}
              </span>
            </span>
            {!channel.nameExact && form.name === keptName && (
              <span className="hint">holds characters this editor cannot show; kept as is unless retyped</span>
            )}
            {fieldError('name')}
          </label>

          <label>
            RX frequency (MHz)
            <input value={form.rx} inputMode="decimal" onChange={filtered('rx', fitDecimal)} />
            {fieldError('rxHz')}
          </label>

          <label>
            Shift
            <select value={form.duplex} onChange={(e) => set('duplex', e.target.value as Duplex)}>
              {(Object.keys(DUPLEX_LABELS) as Duplex[]).map((d) => (
                <option key={d} value={d}>
                  {DUPLEX_LABELS[d]}
                </option>
              ))}
            </select>
            {channel.duplex === null && (
              <span className="hint">the file holds shift code {channel.duplexCode}, not known yet</span>
            )}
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
            CTCSS tone
            <select value={form.toneIndex} onChange={(e) => set('toneIndex', Number(e.target.value))}>
              {CTCSS_TONES_HZ.map((hz, i) => (
                <option key={hz} value={i}>
                  {hz.toFixed(1)} Hz
                </option>
              ))}
              {form.toneIndex >= CTCSS_TONES_HZ.length && <option value={form.toneIndex}>code {form.toneIndex}</option>}
            </select>
            {fieldError('toneIndex')}
          </label>

          <label>
            Squelch type
            <select value={form.squelchCode} onChange={(e) => set('squelchCode', Number(e.target.value))}>
              {codeOptions(SQUELCH_TYPES, form.squelchCode, formatSquelch)}
            </select>
            {fieldError('squelchCode')}
          </label>

          {form.squelchCode === PR_FREQ && (
            <label>
              PR FREQ tone
              <select value={form.prToneCode} onChange={(e) => set('prToneCode', Number(e.target.value))}>
                {PR_TONE_CODES.map((code) => (
                  <option key={code} value={code}>
                    {formatPrTone(code)}
                  </option>
                ))}
                {!PR_TONE_CODES.includes(form.prToneCode) && (
                  <option value={form.prToneCode}>{formatPrTone(form.prToneCode)}</option>
                )}
              </select>
              {fieldError('prToneCode')}
            </label>
          )}

          <label>
            DCS code
            <select value={form.dcsIndex} onChange={(e) => set('dcsIndex', Number(e.target.value))}>
              {DCS_CODES.map((code, i) => (
                <option key={code} value={i}>
                  {code}
                </option>
              ))}
              {form.dcsIndex >= DCS_CODES.length && <option value={form.dcsIndex}>code {form.dcsIndex}</option>}
            </select>
            {fieldError('dcsIndex')}
          </label>

          <label>
            TX power
            <select value={form.powerCode} onChange={(e) => set('powerCode', Number(e.target.value))}>
              {codeOptions(POWERS, form.powerCode, formatPower)}
            </select>
            {fieldError('powerCode')}
          </label>

          <label>
            Scan skip
            <select value={form.skipCode} onChange={(e) => set('skipCode', Number(e.target.value))}>
              {codeOptions(SKIPS, form.skipCode, formatSkip)}
            </select>
            {fieldError('skipCode')}
          </label>

          <label>
            Step
            <select value={form.stepCode} onChange={(e) => set('stepCode', Number(e.target.value))}>
              {codeOptions(STEPS, form.stepCode, formatStep)}
            </select>
            {fieldError('stepCode')}
          </label>

          <label>
            Mode
            <select value={form.modeCode} onChange={(e) => set('modeCode', Number(e.target.value))}>
              {codeOptions(MODES, form.modeCode, formatMode)}
            </select>
            {fieldError('modeCode')}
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
            Bits not decoded yet are kept as they are in the file. Analog/digital (FM, C4FM DN/VW, AMS) is not stored in a memory: the radio's mode
            key selects it.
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
