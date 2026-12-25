import { useEffect, useRef, useState } from 'react'
import { DUPLEX_LABELS, type Duplex } from '../../../codec/duplex'
import { editOf, slotLabel, type Channel, type ChannelEdit } from '../codec/channel'
import { NAME_LENGTH } from '../codec/charset'
import {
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
} from '../codec/tables'
import { CTCSS_TONES_HZ, DCS_CODES } from '../../../codec/tones'
import type { Label, Message } from '../../../codec/result'
import { textOf, tr } from '../../../i18n'
import { filteredInput, fitDecimal, type Fitted } from '../../../ui/fields'
import { editOfForm, fitName, formOf, type Form } from './editorForm'

/** Squelch type that uses the PR FREQ tone (SQUELCH_TYPES). */
const PR_FREQ = 5

interface Props {
  channel: Channel
  changed: boolean
  onSave: (edit: ChannelEdit) => Message | null
  onRevert: () => void
  onClose: () => void
}

/** Options of a select: the known codes, plus the current code when it is not one of them. */
const codeOptions = (known: ReadonlyMap<number, Label>, current: number, format: (c: number) => Label) =>
  [...(known.has(current) ? [] : [current]), ...known.keys()].map((code) => (
    <option key={code} value={code}>
      {textOf(format(code))}
    </option>
  ))

export function ChannelEditor({ channel, changed, onSave, onRevert, onClose }: Props) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [form, setForm] = useState<Form>(() => formOf(editOf(channel)))
  const [errors, setErrors] = useState<Record<string, Message>>({})
  /** True after a keystroke or paste whose characters were dropped, until the next clean one. */
  const [blocked, setBlocked] = useState(false)
  const keptName = channel.name

  useEffect(() => {
    dialog.current?.showModal()
  }, [])

  const set = <K extends keyof Form>(key: K, value: Form[K]) => setForm((f) => ({ ...f, [key]: value }))

  const filtered = (
    key: 'name' | 'rx' | 'offset' | 'tx',
    fit: (value: string, caret: number) => Fitted,
    onDrop?: (dropped: boolean) => void,
  ) => filteredInput(fit, (text) => set(key, text), onDrop)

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
        {textOf(errors[key])}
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
            {tr('channel.enabled')}
          </label>
          {changed && <span className="badge">{tr('channel.changed')}</span>}
        </header>

        <div className="fields">
          <label>
            {tr('channel.name')}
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
              <span>{tr('yaesu/ftm100d:channel.nameHint', { max: NAME_LENGTH })}</span>
              <span className="counter">
                {[...form.name].length}/{NAME_LENGTH}
              </span>
            </span>
            {!channel.nameExact && form.name === keptName && (
              <span className="hint">{tr('channel.nameKept')}</span>
            )}
            {fieldError('name')}
          </label>

          <label>
            {tr('channel.rx')}
            <input value={form.rx} inputMode="decimal" onChange={filtered('rx', fitDecimal)} />
            {fieldError('rxHz')}
          </label>

          <label>
            {tr('channel.shift')}
            <select value={form.duplex} onChange={(e) => set('duplex', e.target.value as Duplex)}>
              {(Object.keys(DUPLEX_LABELS) as Duplex[]).map((d) => (
                <option key={d} value={d}>
                  {tr(DUPLEX_LABELS[d])}
                </option>
              ))}
            </select>
            {channel.duplex === null && (
              <span className="hint">{tr('yaesu/ftm100d:channel.unknownShift', { code: channel.duplexCode })}</span>
            )}
          </label>

          {(form.duplex === 'minus' || form.duplex === 'plus') && (
            <label>
              {tr('channel.offset')}
              <input value={form.offset} inputMode="decimal" onChange={filtered('offset', fitDecimal)} />
              {fieldError('offsetHz')}
            </label>
          )}

          {form.duplex === 'split' && (
            <label>
              {tr('channel.tx')}
              <input value={form.tx} inputMode="decimal" onChange={filtered('tx', fitDecimal)} />
              {fieldError('txHz')}
            </label>
          )}

          <label>
            {tr('channel.tone')}
            <select value={form.toneIndex} onChange={(e) => set('toneIndex', Number(e.target.value))}>
              {CTCSS_TONES_HZ.map((hz, i) => (
                <option key={hz} value={i}>
                  {hz.toFixed(1)} Hz
                </option>
              ))}
              {form.toneIndex >= CTCSS_TONES_HZ.length && <option value={form.toneIndex}>{tr('value.code', { code: form.toneIndex })}</option>}
            </select>
            {fieldError('toneIndex')}
          </label>

          <label>
            {tr('channel.squelchType')}
            <select value={form.squelchCode} onChange={(e) => set('squelchCode', Number(e.target.value))}>
              {codeOptions(SQUELCH_TYPES, form.squelchCode, formatSquelch)}
            </select>
            {fieldError('squelchCode')}
          </label>

          {form.squelchCode === PR_FREQ && (
            <label>
              {tr('yaesu:channel.prTone')}
              <select value={form.prToneCode} onChange={(e) => set('prToneCode', Number(e.target.value))}>
                {PR_TONE_CODES.map((code) => (
                  <option key={code} value={code}>
                    {textOf(formatPrTone(code))}
                  </option>
                ))}
                {!PR_TONE_CODES.includes(form.prToneCode) && (
                  <option value={form.prToneCode}>{textOf(formatPrTone(form.prToneCode))}</option>
                )}
              </select>
              {fieldError('prToneCode')}
            </label>
          )}

          <label>
            {tr('channel.dcs')}
            <select value={form.dcsIndex} onChange={(e) => set('dcsIndex', Number(e.target.value))}>
              {DCS_CODES.map((code, i) => (
                <option key={code} value={i}>
                  {code}
                </option>
              ))}
              {form.dcsIndex >= DCS_CODES.length && <option value={form.dcsIndex}>{tr('value.code', { code: form.dcsIndex })}</option>}
            </select>
            {fieldError('dcsIndex')}
          </label>

          <label>
            {tr('channel.power')}
            <select value={form.powerCode} onChange={(e) => set('powerCode', Number(e.target.value))}>
              {codeOptions(POWERS, form.powerCode, formatPower)}
            </select>
            {fieldError('powerCode')}
          </label>

          <label>
            {tr('channel.scanSkip')}
            <select value={form.skipCode} onChange={(e) => set('skipCode', Number(e.target.value))}>
              {codeOptions(SKIPS, form.skipCode, formatSkip)}
            </select>
            {fieldError('skipCode')}
          </label>

          <label>
            {tr('channel.step')}
            <select value={form.stepCode} onChange={(e) => set('stepCode', Number(e.target.value))}>
              {codeOptions(STEPS, form.stepCode, formatStep)}
            </select>
            {fieldError('stepCode')}
          </label>

          <label>
            {tr('channel.mode')}
            <select value={form.modeCode} onChange={(e) => set('modeCode', Number(e.target.value))}>
              {codeOptions(MODES, form.modeCode, formatMode)}
            </select>
            {fieldError('modeCode')}
          </label>

          <label
            className="check"
            title={tr('yaesu:channel.clockShiftTitle')}
          >
            <input type="checkbox" checked={form.clockShift} onChange={(e) => set('clockShift', e.target.checked)} />
            {tr('yaesu:channel.clockShift')}
          </label>
        </div>

        <details className="raw">
          <summary>{tr('channel.record')}</summary>
          <code>{[...channel.record].map((b) => b.toString(16).padStart(2, '0')).join(' ')}</code>
          <p>
            {tr('yaesu/ftm100d:channel.kept')}
          </p>
        </details>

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
