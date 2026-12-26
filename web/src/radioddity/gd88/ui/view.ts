// A channel of the GD-88 as the list shows it.

import { formatMhz } from '../../../codec/frequency'
import { unknownCode } from '../../../codec/result'
import { textOf, tr } from '../../../i18n'
import type { ChannelView } from '../../../ui/model'
import type { Channel, Tone } from '../codec/channel'
import { DCS, TONES_HZ } from '../codec/tables'

const toneText = ({ kind, index }: Tone): string => {
  if (kind === 'off') return ''
  const hz = TONES_HZ[index]
  const code = DCS[index]
  return kind === 'ctcss'
    ? hz === undefined ? textOf(unknownCode(index)) : `${hz.toFixed(1)} Hz`
    : code === undefined ? textOf(unknownCode(index)) : (kind === 'dcs' ? `D${code}N` : `D${code}I`)
}

const analogSquelch = ({ rxTone, txTone }: Channel): string => {
  const [rx, tx] = [toneText(rxTone), toneText(txTone)]
  return rx === tx ? rx : [rx && `RX ${rx}`, tx && `TX ${tx}`].filter(Boolean).join(' / ')
}

const shiftText = ({ rxHz, txHz, rxOnly }: Channel): string => {
  const shift = txHz - rxHz
  return rxOnly
    ? tr('radioddity/gd88:channel.rxOnly')
    : shift === 0
      ? ''
      : Math.abs(shift) < 100_000_000
        ? `${shift < 0 ? '−' : '+'} ${(Math.abs(shift) / 1_000_000).toFixed(3)}`
        : `TX ${formatMhz(txHz)}`
}

/** `contacts` holds the names of the contacts, by their number. */
export const viewOf = (c: Channel, slot: number, contacts: ReadonlyMap<number, string>): ChannelView => {
  const analog = c.wide ? 'FM' : 'NFM'
  const digital = `CC${c.rxColorCode}${c.doubleSlot ? ` TS${c.txSlot}` : ''} ${contacts.get(c.contactId) ?? ''}`.trim()
  return {
    slot,
    // A channel exists or not: it cannot be switched off.
    used: true,
    fixed: true,
    name: c.name,
    rxHz: c.rxHz,
    shift: shiftText(c),
    squelch: [c.type === 'digital' ? '' : analogSquelch(c), c.type === 'analog' ? '' : digital].filter(Boolean).join(' · '),
    power: tr(`radioddity/gd88:power.${c.highPower ? 'high' : 'low'}`),
    skip: '',
    step: '',
    mode: c.type === 'analog' ? analog : c.type === 'digital' ? 'DMR' : `${analog} + DMR`,
  }
}
