// A channel of the AT-D878UVII Plus as the list shows it.

import { formatMhz } from '../../../codec/frequency'
import { textOf, tr } from '../../../i18n'
import { message, unknownCode, type Label } from '../../../codec/result'
import type { ChannelView } from '../../../ui/model'
import { CUSTOM_TONE, POWERS, TONES_HZ, type Channel, type Tone } from '../codec/channel'

export const dcsLabel = (code: number): string => code.toString(8).padStart(3, '0')
export const toneLabel = (code: number, customHz: number): Label => {
  const hz = code === CUSTOM_TONE ? customHz : TONES_HZ[code]
  return hz === undefined ? unknownCode(code) : `${hz.toFixed(1)} Hz`
}
export const powerLabel = (code: number): Label => message(`anytone/d878uvii:power.${POWERS[code] ?? 'low'}`)

const toneText = ({ kind, code }: Tone, customHz: number): string =>
  kind === 'off' ? '' : kind === 'ctcss' ? textOf(toneLabel(code, customHz)) : (kind === 'dcs' ? `D${dcsLabel(code)}N` : `D${dcsLabel(code)}I`)

const analogSquelch = ({ rxTone, txTone, customToneHz }: Channel): string => {
  const [rx, tx] = [toneText(rxTone, customToneHz), toneText(txTone, customToneHz)]
  return rx === tx ? rx : [rx && `RX ${rx}`, tx && `TX ${tx}`].filter(Boolean).join(' / ')
}

const shiftText = ({ rxHz, txHz, rxOnly }: Channel): string => {
  const shift = txHz - rxHz
  return rxOnly
    ? tr('anytone/d878uvii:channel.rxOnly')
    : shift === 0
      ? ''
      : Math.abs(shift) < 100_000_000
        ? `${shift < 0 ? '−' : '+'} ${(Math.abs(shift) / 1_000_000).toFixed(3)}`
        : `TX ${formatMhz(txHz)}`
}

/** `talkGroups` holds their names, by place. */
export const viewOf = (c: Channel, slot: number, used: boolean, fixed: boolean, talkGroups: ReadonlyMap<number, string>): ChannelView => {
  const analog = c.wide ? 'FM' : 'NFM'
  const digital = `CC${c.colorCode} TS${c.timeSlot} ${talkGroups.get(c.talkGroup) ?? ''}`.trim()
  return {
    slot,
    used,
    fixed,
    name: c.name,
    rxHz: c.rxHz,
    shift: shiftText(c),
    squelch: [c.type === 'digital' ? '' : analogSquelch(c), c.type === 'analog' ? '' : digital].filter(Boolean).join(' · '),
    power: textOf(powerLabel(c.powerCode)),
    skip: '',
    step: '',
    mode: c.type === 'analog' ? analog : c.type === 'digital' ? 'DMR' : `${analog} + DMR`,
  }
}

/** A channel never programmed holds nothing to show. */
export const emptyView = (slot: number): ChannelView => ({ slot, used: false, name: '', rxHz: 0, shift: '', squelch: '', power: '', skip: '', step: '', mode: '' })
