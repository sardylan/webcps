import { useEffect, useMemo, useRef, useState } from 'react'
import { formatMhz, parseMhz, parseMhzFrom } from '../../../codec/frequency'
import { message, ok, type Label, type Message } from '../../../codec/result'
import { readForm, saveForm } from '../../../codec/settings'
import { textOf, tr } from '../../../i18n'
import { filteredInput, fitDecimal, fitShift, fitText } from '../../../ui/fields'
import type { ChannelDialogProps } from '../../../ui/model'
import {
  CHANNEL_TYPES,
  CUSTOM_TONE,
  DCS,
  POWERS,
  readChannel,
  setChannelUsed,
  usesTxColorCodes,
  SQUELCH_MODES,
  TONE_KINDS,
  TONES_HZ,
  TX_POLICIES,
  validateChannel,
  writeChannel,
  type Channel,
  type ChannelType,
  type Tone,
} from '../codec/channel'
import { channelSettings } from '../codec/channelSettings'
import type { D878Image } from '../codec/image'
import { readMembers, ZONE_KIND } from '../codec/members'
import { nameCharacter, NAME_LENGTH } from '../codec/name'
import { CHANNELS, isUsed, RADIO_IDS, readNames, RX_GROUPS, SCAN_LISTS, TALK_GROUPS, ZONES, type Table } from '../codec/tables'
import { dcsLabel, powerLabel, toneLabel } from './view'

type Labels = ReadonlyMap<number, Label>
const labels = (count: number, label: (code: number) => Label): Labels => new Map(Array.from({ length: count }, (_, code) => [code, label(code)]))

const COLOR_CODES = labels(16, String)
const TIME_SLOTS: Labels = new Map([[1, '1'], [2, '2']])
const POWER_LABELS = labels(POWERS.length, powerLabel)
const SQUELCH_LABELS = labels(SQUELCH_MODES.length, (code) => message(`anytone/d878uvii:squelch.${SQUELCH_MODES[code] ?? ''}`))
const POLICY_LABELS = labels(TX_POLICIES.length, (code) => message(`anytone/d878uvii:policy.${TX_POLICIES[code] ?? ''}`))
const CTCSS_LABELS = labels(TONES_HZ.length, (code) => toneLabel(code, 0))
const DCS_LABELS: Labels = new Map(DCS.map((code) => [code, dcsLabel(code)]))

type NumberKey = 'powerCode' | 'squelchCode' | 'txPolicyCode' | 'colorCode' | 'txColorCode' | 'timeSlot' | 'talkGroup' | 'radioId'

/** The channel dialog of the AT-D878UVII Plus. Saving a channel switched off switches it on. */
export function ChannelEditor({ image, slot, changed, onSave, onRevert, onClose }: ChannelDialogProps<D878Image>) {
  const [base] = useState(() => (isUsed(image, CHANNELS, slot) ? image : setChannelUsed(image, slot, true)))
  const stored = readChannel(base, slot)
  const dialog = useRef<HTMLDialogElement>(null)
  const [form, setForm] = useState(() => ({ ...stored, rx: formatMhz(stored.rxHz), tx: formatMhz(stored.txHz) }))
  const analog = form.type !== 'digital'
  const digital = form.type !== 'analog'
  const [ownTxCode] = useState(() => usesTxColorCodes(image))
  const more = { menu: useMemo(() => channelSettings(base, slot, analog, digital), [base, slot, analog, digital]), texts: [] }
  /** What was chosen among the less used settings, by their id. */
  const [chosen, setChosen] = useState<Record<string, string>>({})
  const moreForm = { ...readForm(base.bytes, more), ...chosen }
  const [errors, setErrors] = useState<Partial<Record<string, Message>>>({})
  const zones = [...readNames(image, ZONES)].filter(([zone]) => readMembers(image, ZONE_KIND, zone).includes(slot)).map(([, name]) => name)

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
      ...validateChannel(base, channel, stored),
      ...(!rxHz.ok && { rxHz: rxHz.error }),
      ...(!txHz.ok && { txHz: txHz.error }),
    }
    const result = Object.keys(found).length === 0 ? writeChannel(base, slot, channel) : null
    if (result?.ok) {
      onSave({ ...result.value, bytes: saveForm(result.value.bytes, more, moreForm).bytes })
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
  const options = (known: Labels, current: number, unknown: Label = message('value.codeAsRead', { code: current })) =>
    [...(known.has(current) ? [] : ([[current, unknown]] as const)), ...known].map(([code, label]) => (
      <option key={code} value={code}>
        {textOf(label)}
      </option>
    ))

  /** The color code for transmitting follows the other one while they are the same. */
  const choose = (key: NumberKey, value: number) =>
    set({ [key]: value, ...(key === 'colorCode' && ownTxCode && form.txColorCode === form.colorCode && { txColorCode: value }) })

  const numberSelect = (key: NumberKey, label: string, known: Labels) => (
    <label>
      {label}
      <select value={form[key]} onChange={(e) => choose(key, Number(e.target.value))}>
        {options(known, form[key])}
      </select>
      {fieldError(key)}
    </label>
  )

  /** A list that a channel may have or not. */
  const listSelect = (key: 'rxGroup' | 'scanList', label: string, table: Table) => (
    <label>
      {label}
      <select value={form[key] ?? ''} onChange={(e) => set({ [key]: e.target.value === '' ? null : Number(e.target.value) })}>
        <option value="">{tr('value.none')}</option>
        {options(readNames(base, table), form[key] ?? -1).filter((option) => option.key !== '-1')}
      </select>
      {fieldError(key)}
    </label>
  )

  const toneSelects = (key: 'rxTone' | 'txTone', kindLabel: string, codeLabel: string) => {
    const { kind, code } = form[key]
    // The first of its table, for a kind just chosen.
    const first = (next: Tone['kind']) => (next === 'dcs' || next === 'dcsInverted' ? (DCS[0] ?? 0) : 0)
    return (
      <>
        <label>
          {kindLabel}
          <select value={kind} onChange={(e) => set({ [key]: { kind: e.target.value as Tone['kind'], code: first(e.target.value as Tone['kind']) } })}>
            {TONE_KINDS.map((k) => (
              <option key={k} value={k}>
                {tr(`anytone/d878uvii:tone.${k}`)}
              </option>
            ))}
          </select>
        </label>
        {kind !== 'off' && (
          <label>
            {codeLabel}
            <select value={code} onChange={(e) => set({ [key]: { kind, code: Number(e.target.value) } })}>
              {kind === 'ctcss' ? options(CTCSS_LABELS, code, code === CUSTOM_TONE ? toneLabel(code, stored.customToneHz) : undefined) : options(DCS_LABELS, code, dcsLabel(code))}
            </select>
            {fieldError(key)}
          </label>
        )}
      </>
    )
  }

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
          <h2 id="editor-title">{slot + 1}</h2>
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
            <span className="hint">{tr('anytone/d878uvii:channel.nameHint', { max: NAME_LENGTH })}</span>
            {fieldError('name')}
          </label>
          <label>
            {tr('anytone/d878uvii:channel.type')}
            <select value={form.type} onChange={(e) => set({ type: e.target.value as ChannelType })}>
              {CHANNEL_TYPES.map((type) => (
                <option key={type} value={type}>
                  {tr(`anytone/d878uvii:type.${type}`)}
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
            <span className="hint">{tr('anytone/d878uvii:channel.shiftHint')}</span>
            {fieldError('txHz')}
          </label>
          {numberSelect('powerCode', tr('channel.power'), POWER_LABELS)}
          {numberSelect('txPolicyCode', tr('anytone/d878uvii:channel.policy'), POLICY_LABELS)}
          <label className="check">
            <input type="checkbox" checked={form.rxOnly} onChange={(e) => set({ rxOnly: e.target.checked })} />
            {tr('anytone/d878uvii:channel.rxOnly')}
          </label>

          {analog && (
            <>
              <label>
                {tr('anytone/d878uvii:channel.bandwidth')}
                <select value={form.wide ? '25' : '12.5'} onChange={(e) => set({ wide: e.target.value === '25' })}>
                  {['12.5', '25'].map((khz) => (
                    <option key={khz} value={khz}>{`${khz} kHz`}</option>
                  ))}
                </select>
              </label>
              {toneSelects('rxTone', tr('anytone/d878uvii:channel.rxTone'), tr('anytone/d878uvii:channel.rxCode'))}
              {toneSelects('txTone', tr('anytone/d878uvii:channel.txTone'), tr('anytone/d878uvii:channel.txCode'))}
              {numberSelect('squelchCode', tr('anytone/d878uvii:channel.squelch'), SQUELCH_LABELS)}
            </>
          )}

          {digital && (
            <>
              {numberSelect('talkGroup', tr('anytone/d878uvii:channel.talkGroup'), readNames(base, TALK_GROUPS))}
              {listSelect('rxGroup', tr('anytone/d878uvii:channel.rxGroup'), RX_GROUPS)}
              {numberSelect('radioId', tr('anytone/d878uvii:channel.radioId'), readNames(base, RADIO_IDS))}
              {numberSelect('colorCode', tr('anytone/d878uvii:channel.colorCode'), COLOR_CODES)}
              {ownTxCode && numberSelect('txColorCode', tr('anytone/d878uvii:channel.txColorCode'), COLOR_CODES)}
              {numberSelect('timeSlot', tr('anytone/d878uvii:channel.timeSlot'), TIME_SLOTS)}
            </>
          )}
          {listSelect('scanList', tr('anytone/d878uvii:channel.scanList'), SCAN_LISTS)}
        </div>

        {[...new Set(more.menu.map((s) => s.group))].map((group) => (
          <details key={group}>
            <summary>{tr(group)}</summary>
            <div className="fields">
              {more.menu
                .filter((s) => s.group === group)
                .map((s) => (
                  <label key={s.id}>
                    {tr(s.label)}
                    <select value={moreForm[s.id]} onChange={(e) => setChosen((c) => ({ ...c, [s.id]: e.target.value }))}>
                      {options(new Map(s.values.kind === 'options' ? s.values.options.map((o) => [o.code, o.label]) : []), Number(moreForm[s.id]))}
                    </select>
                  </label>
                ))}
            </div>
          </details>
        ))}

        {zones.length > 0 && <p className="hint">{tr('anytone/d878uvii:channel.zones', { zones: zones.join(', ') })}</p>}
        <p className="hint">{tr('anytone/d878uvii:channel.kept')}</p>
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
