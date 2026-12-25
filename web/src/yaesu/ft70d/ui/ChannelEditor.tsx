import { useEffect, useRef, useState } from 'react'
import { DUPLEX_LABELS, type Duplex } from '../../../codec/duplex'
import { editOf, readChannel, setEnabled, slotLabel, validateEdit, writeChannel, type ChannelEdit } from '../codec/channel'
import { NAME_CHARACTERS, NAME_LENGTH, nameCharacter } from '../codec/charset'
import type { Ft70Image } from '../codec/image'
import {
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
} from '../codec/tables'
import { CTCSS_TONES_HZ, DCS_CODES } from '../../../codec/tones'
import { formatMhz, parseMhz } from '../../../codec/frequency'
import { textOf, tr } from '../../../i18n'
import { message, type Label, type Message } from '../../../codec/result'
import { filteredInput, fitDecimal, fitText, type Fitted } from '../../../ui/fields'
import type { ChannelDialogProps } from '../../../ui/model'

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
const fitName = (value: string, caret: number): Fitted => fitText(value, caret, nameCharacter, NAME_LENGTH)

/** Options of a select: the known codes, plus the current code when it is not one of them. */
const codeOptions = (known: ReadonlyMap<number, Label>, current: number) =>
  [...(known.has(current) ? [] : [current]), ...known.keys()].map((code) => (
    <option key={code} value={code}>
      {textOf(known.get(code) ?? message('value.codeAsRead', { code }))}
    </option>
  ))

/** The FT-70D's channel dialog: every field of the record whose meaning is known. */
export function ChannelEditor({ image, slot, changed, onSave, onRevert, onClose }: ChannelDialogProps<Ft70Image>) {
  const channel = readChannel(image, slot)
  const original = editOf(channel)
  const dialog = useRef<HTMLDialogElement>(null)
  const [form, setForm] = useState<Form>(() => formOf(original, channel.used))
  const [errors, setErrors] = useState<Record<string, Message>>({})
  const [blocked, setBlocked] = useState(false)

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
    const rx = parseMhz(form.rx)
    const offset = form.duplex === 'minus' || form.duplex === 'plus' ? parseMhz(form.offset) : { ok: true as const, value: original.offsetHz }
    const tx = form.duplex === 'split' ? parseMhz(form.tx) : { ok: true as const, value: original.txHz }
    const { enabled, rx: _rx, offset: _offset, tx: _tx, ...rest } = form
    const edit: ChannelEdit = { ...rest, rxHz: rx.ok ? rx.value : 0, offsetHz: offset.ok ? offset.value : 0, txHz: tx.ok ? tx.value : 0 }
    const found: Record<string, Message> = {
      ...(channel.valid ? validateEdit(edit, original) : validateEdit(edit)),
      ...(rx.ok ? {} : { rxHz: rx.error }),
      ...(offset.ok ? {} : { offsetHz: offset.error }),
      ...(tx.ok ? {} : { txHz: tx.error }),
    } as Record<string, Message>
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
        {textOf(errors[key])}
      </span>
    )

  const numberSelect = (key: keyof Form & ('stepCode' | 'modeCode' | 'powerCode' | 'skipCode' | 'squelchCode' | 'dcsPolarity' | 'rfSquelch'), label: string, table: ReadonlyMap<number, Label>) => (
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
              {tr('channel.enabled')}
            </label>
          )}
          {changed && <span className="badge">{tr('channel.changed')}</span>}
        </header>

        {!channel.valid && <p className="hint">{tr('yaesu/ft70d:channel.neverWritten')}</p>}

        <div className="fields">
          <label>
            {tr('channel.name')}
            <input
              value={form.name}
              onChange={filtered('name', fitName, setBlocked)}
              spellCheck={false}
              autoComplete="off"
              aria-describedby="name-info"
              autoFocus
            />
            <span className={`hint name-info${blocked ? ' blocked' : ''}`} id="name-info" aria-live="polite">
              <span title={NAME_CHARACTERS}>{tr('yaesu/ft70d:channel.nameHint', { max: NAME_LENGTH })}</span>
              <span className="counter">
                {[...form.name].length}/{NAME_LENGTH}
              </span>
            </span>
            {!channel.nameExact && form.name === original.name && (
              <span className="hint">{tr('channel.nameKept')}</span>
            )}
            {fieldError('name')}
          </label>

          <label className="check">
            <input type="checkbox" checked={form.showName} onChange={(e) => set('showName', e.target.checked)} />
            {tr('yaesu/ft70d:channel.showName')}
          </label>

          <label>
            {tr('channel.rx')}
            <input value={form.rx} inputMode="decimal" onChange={filtered('rx', fitDecimal)} />
            {fieldError('rxHz')}
          </label>

          {numberSelect('stepCode', tr('channel.step'), STEPS)}

          <label className="check" title={tr('yaesu/ft70d:channel.autoStepTitle')}>
            <input type="checkbox" checked={form.autoStep} onChange={(e) => set('autoStep', e.target.checked)} />
            {tr('yaesu/ft70d:channel.autoStep')}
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
            {tr('yaesu/ft70d:channel.digitalMode')}
            <select value={form.digital} onChange={(e) => set('digital', e.target.value as Digital)}>
              {[...DIGITAL_MODES].map(([code, label]) => (
                <option key={code} value={code}>
                  {textOf(label)}
                </option>
              ))}
            </select>
          </label>

          {numberSelect('modeCode', tr('yaesu/ft70d:channel.analogMode'), MODES)}

          <label className="check" title={tr('yaesu/ft70d:channel.autoModeTitle')}>
            <input type="checkbox" checked={form.autoMode} onChange={(e) => set('autoMode', e.target.checked)} />
            {tr('yaesu/ft70d:channel.autoMode')}
          </label>

          <label className="check">
            <input type="checkbox" checked={form.narrow} onChange={(e) => set('narrow', e.target.checked)} />
            {tr('yaesu/ft70d:channel.narrow')}
          </label>

          {numberSelect('squelchCode', tr('channel.squelchType'), SQUELCH_TYPES)}

          {usesTone && (
            <label>
              {tr('channel.tone')}
              <select value={form.toneIndex} onChange={(e) => set('toneIndex', Number(e.target.value))}>
                {CTCSS_TONES_HZ.map((hz, i) => (
                  <option key={hz} value={i}>
                    {hz.toFixed(1)} Hz
                  </option>
                ))}
                {form.toneIndex >= CTCSS_TONES_HZ.length && <option value={form.toneIndex}>{tr('value.codeAsRead', { code: form.toneIndex })}</option>}
              </select>
              {fieldError('toneIndex')}
            </label>
          )}

          {usesDcs && (
            <>
              <label>
                {tr('channel.dcs')}
                <select value={form.dcsIndex} onChange={(e) => set('dcsIndex', Number(e.target.value))}>
                  {DCS_CODES.map((code, i) => (
                    <option key={code} value={i}>
                      {code}
                    </option>
                  ))}
                  {form.dcsIndex >= DCS_CODES.length && <option value={form.dcsIndex}>{tr('value.codeAsRead', { code: form.dcsIndex })}</option>}
                </select>
                {fieldError('dcsIndex')}
              </label>
              {numberSelect('dcsPolarity', tr('yaesu/ft70d:channel.polarity'), DCS_POLARITIES)}
            </>
          )}

          {form.squelchCode === PR_FREQ_SQUELCH && (
            <label>
              {tr('yaesu:channel.prTone')}
              <select value={form.prToneCode} onChange={(e) => set('prToneCode', Number(e.target.value))}>
                {PR_TONE_CODES.map((code) => (
                  <option key={code} value={code}>
                    {textOf(formatPrTone(code))}
                  </option>
                ))}
                {!PR_TONE_CODES.includes(form.prToneCode) && <option value={form.prToneCode}>{textOf(formatPrTone(form.prToneCode))}</option>}
              </select>
              {fieldError('prToneCode')}
            </label>
          )}

          {numberSelect('rfSquelch', tr('yaesu/ft70d:channel.rfSquelch'), RF_SQUELCH)}
          {numberSelect('powerCode', tr('channel.power'), POWERS)}
          {channel.switchable && numberSelect('skipCode', tr('channel.scanSkip'), SKIPS)}

          <label className="check">
            <input type="checkbox" checked={form.attenuator} onChange={(e) => set('attenuator', e.target.checked)} />
            {tr('yaesu/ft70d:channel.attenuator')}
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
            {tr('yaesu/ft70d:channel.kept')}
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
