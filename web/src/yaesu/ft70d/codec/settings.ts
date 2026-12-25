// FT-70D settings (doc/analysis/FT70D/ft70d-format.md, Settings). The names and the order of the values follow the
// radio's Setup menu as the open-source CHIRP driver lists them (its offsets are these + 10, the
// identification frame). Only the settings listed here are written; every other byte is kept.

import { bits, indexed, ON_OFF, setting, shifted, isAllowed, type MenuSetting, type MenuValues } from '../../../codec/menu'
import { fail, ok, type Result } from '../../../codec/result'
import {
  CALLSIGN_CHARACTERS,
  CALLSIGN_LENGTH,
  decodeCallsign,
  decodeDtmf,
  decodeName,
  DTMF_LENGTH,
  dtmfCharacter,
  encodeCallsign,
  encodeDtmf,
  encodeName,
  nameCharacter,
  NAME_FIELD,
  NAME_LENGTH,
  PASSWORD_LENGTH,
  passwordCharacter,
} from './charset'
import { patchImage, type Ft70Image } from './image'

const SETTINGS_BLOCK = 1_088
const DIGITAL_BLOCK = 52_928
const DTMF = 2_368
export const DTMF_COUNT = 10
/** Each bank name: two bytes for its character set, then the name. */
const BANKS = 3_828
const BANK_SIZE = 2 + NAME_FIELD
export const BANK_COUNT = 24

/** Where the settings are: everything written here lies in these regions. */
const REGIONS: readonly { offset: number; length: number }[] = [
  { offset: SETTINGS_BLOCK, length: 384 },
  { offset: DIGITAL_BLOCK, length: 384 },
  { offset: DTMF, length: DTMF_COUNT * DTMF_LENGTH },
  { offset: BANKS, length: BANK_COUNT * BANK_SIZE },
]

const CALLSIGN = DIGITAL_BLOCK + 6
const OPENING_TEXT = SETTINGS_BLOCK + 56
const PASSWORD = SETTINGS_BLOCK + 76

const s = (offset: number) => SETTINGS_BLOCK + offset
const d = (offset: number) => DIGITAL_BLOCK + offset

const options = (list: readonly [number, string][]): MenuValues => ({
  kind: 'options',
  options: list.map(([code, label]) => ({ code, label })),
})

const halfSeconds = (from: number, to: number): string[] =>
  Array.from({ length: Math.round((to - from) * 2) + 1 }, (_, i) => `${(from + i / 2).toFixed(1)} s`)

/** 0.1–0.9 s, then 1.0–10.0 s in 0.5 s steps (dual watch interval, scan restart). */
const SHORT_TIMES = [...Array.from({ length: 9 }, (_, i) => `0.${i + 1} s`), ...halfSeconds(1, 10)]

const LEVELS = (n: number): MenuValues => indexed(Array.from({ length: n }, (_, i) => `Level ${i + 1}`))

const OFF_ON_SWAPPED = options([
  [0, 'ON'],
  [1, 'OFF'],
])

const UNCHECKED = 'Value order from CHIRP, not yet checked on a radio.'

export const MENU_SETTINGS: readonly MenuSetting[] = [
  setting('apo', 'Power and display', '02 APO (auto power off)', bits(s(115), 0, 5), indexed(['OFF', ...Array.from({ length: 24 }, (_, i) => `${((i + 1) / 2).toFixed(1)} h`)])),
  setting('dimmer', 'Power and display', '14 DIMMER', bits(s(132)), LEVELS(6)),
  setting('lamp', 'Power and display', '28 LAMP', bits(s(138)), indexed([...Array.from({ length: 9 }, (_, i) => `KEY ${i + 2} s`), 'CONTINUOUS', 'OFF'])),
  setting('busyLed', 'Power and display', '10 BSY.LED', bits(s(168), 0, 1), ON_OFF),
  setting('scanLamp', 'Power and display', '51 SCN.LMP', bits(s(158), 5, 1), ON_OFF),
  setting('lock', 'Power and display', '30 LOCK', bits(s(139)), indexed(['KEY', 'DIAL', 'KEY+DIAL', 'PTT', 'KEY+PTT', 'DIAL+PTT', 'ALL'])),
  setting('openingMode', 'Power and display', 'Opening message', bits(s(53)), indexed(['OFF', 'DC', 'MSG'])),
  setting('passwordOn', 'Power and display', '40 PASSWD (ask the password at power-on)', bits(s(162), 0, 1), ON_OFF),

  setting('beep', 'Sound', '04 BEEP', bits(s(119), 0, 2), indexed(['OFF', 'KEY+SCAN', 'KEY'])),
  setting('beepLevel', 'Sound', '05 BEP.LVL', bits(s(118), 0, 3), LEVELS(7), UNCHECKED),
  setting('beepEdge', 'Sound', '06 Beep at band edge', bits(s(159), 3, 1), ON_OFF),
  setting('standbyBeep', 'Sound', '07 BEP.STB', bits(d(180)), OFF_ON_SWAPPED, UNCHECKED),
  setting('bell', 'Sound', '08 BELL', bits(s(117)), options([...Array.from({ length: 20 }, (_, i): [number, string] => [i + 1, `${i + 1} time${i === 0 ? '' : 's'}`]), [21, 'CONTINUOUS']])),

  setting('micGain', 'Transmit and receive', '31 MCGAIN', bits(s(141)), LEVELS(9)),
  setting('tot', 'Transmit and receive', '56 TOT (time-out timer)', bits(s(154)), indexed(['OFF', ...Array.from({ length: 20 }, (_, i) => `${((i + 1) / 2).toFixed(1)} min`)])),
  setting('pttDelay', 'Transmit and receive', '42 PTT.DLY', bits(s(144)), indexed(['OFF', '20 ms', '50 ms', '100 ms', '200 ms'])),
  setting('bclo', 'Transmit and receive', '03 BCLO (busy channel lock-out)', bits(s(159), 4, 1), ON_OFF),
  setting('ars', 'Transmit and receive', '45 Auto repeater shift (ARS)', bits(s(158), 3, 1), ON_OFF),
  setting('squelchLevel', 'Transmit and receive', 'Squelch level', bits(s(80), 0, 4), { kind: 'number', min: 0, max: 15, unit: '' }),
  setting('moni', 'Transmit and receive', '32 M/T-CL (MONI key)', bits(s(160), 0, 1), indexed(['MONITOR', 'T-CALL'])),

  setting('amsTxMode', 'Digital', 'AMS TX mode', bits(d(178)), options([
    [0, 'AUTO'],
    [2, 'TX FM FIXED'],
    [3, 'TX DN FIXED'],
  ])),
  setting('digitalPopup', 'Digital', '15 DIG.POP', bits(d(109)), options([
    [0, 'OFF'],
    ...['2 s', '4 s', '6 s', '8 s', '10 s', '20 s', '30 s', '60 s', 'CONTINUOUS'].map((label, i): [number, string] => [i + 10, label]),
  ])),
  setting('vwMode', 'Digital', '16 DIG VW', bits(d(186)), OFF_ON_SWAPPED, UNCHECKED),
  setting('dgIdRx', 'Digital', 'DG-ID RX', bits(d(184)), { kind: 'number', min: 0, max: 99, unit: '' }),
  setting('dgIdTx', 'Digital', 'DG-ID TX', bits(d(185)), { kind: 'number', min: 0, max: 99, unit: '' }),
  setting('wiresDgId', 'Digital', '63 W-DGID (WIRES-X DG-ID)', bits(d(4), 0, 7), options([[0, 'AUTO'], ...Array.from({ length: 99 }, (_, i): [number, string] => [i + 1, `DG-ID ${String(i + 1).padStart(2, '0')}`])])),

  setting('scanResume', 'Scan and memory', '52 SCN.RSM (scan resume)', bits(s(112), 0, 5), indexed([...halfSeconds(2, 10), 'BUSY', 'HOLD'])),
  setting('scanRestart', 'Scan and memory', '53 SCN.STR (scan restart)', bits(s(146)), indexed(SHORT_TIMES)),
  setting('dwInterval', 'Scan and memory', '21 DW INT (dual watch interval)', bits(s(143)), indexed(SHORT_TIMES)),
  setting('dwRevert', 'Scan and memory', '23 DW RVT (dual watch revert)', bits(s(163), 0, 1), ON_OFF),
  setting('vfoMode', 'Scan and memory', '60 VFO.MOD', bits(s(158), 7, 1), indexed(['ALL', 'BAND'])),
  setting('mwMode', 'Scan and memory', '34 MW MD (memory write)', bits(s(161), 0, 1), indexed(['LOWER', 'NEXT'])),
  setting('homeRev', 'Scan and memory', '26 HM/RV (HOME/REV key)', bits(s(160), 1, 1), indexed(['HOME', 'REV'])),
  setting('homeVfo', 'Scan and memory', '27 HM-VFO', bits(s(163), 3, 1), ON_OFF),

  setting('sqlExpansion', 'Signaling', '54 Squelch expansion', bits(s(158), 1, 1), ON_OFF),
  setting('tsSpeed', 'Signaling', '58 Tone search speed', bits(s(158), 4, 1), indexed(['FAST', 'SLOW'])),
  setting('tsMute', 'Signaling', '57 Tone search mute', bits(s(159), 6, 1), ON_OFF),
  setting('dtmfMode', 'Signaling', 'DTMF mode', bits(s(158), 0, 1), indexed(['MANUAL', 'AUTO'])),
  setting('dtmfSpeed', 'Signaling', '20 DTMF speed', bits(s(158), 2, 1), indexed(['50 ms', '100 ms'])),
  setting('dtmfDelay', 'Signaling', '18 DT DLY (DTMF delay)', bits(s(133)), indexed(['50 ms', '250 ms', '450 ms', '750 ms', '1000 ms'])),
  setting('pagerRx1', 'Signaling', 'Pager RX code 1', shifted(bits(s(72)), -1), { kind: 'number', min: 1, max: 50, unit: '' }),
  setting('pagerRx2', 'Signaling', 'Pager RX code 2', shifted(bits(s(73)), -1), { kind: 'number', min: 1, max: 50, unit: '' }),
  setting('pagerTx1', 'Signaling', 'Pager TX code 1', shifted(bits(s(74)), -1), { kind: 'number', min: 1, max: 50, unit: '' }),
  setting('pagerTx2', 'Signaling', 'Pager TX code 2', shifted(bits(s(75)), -1), { kind: 'number', min: 1, max: 50, unit: '' }),
  setting('pagerAnswerBack', 'Signaling', '37 PAG.ABK (pager answer back)', bits(s(163), 2, 1), ON_OFF),
  setting('wxAlert', 'Signaling', '61 Weather alert', bits(s(162), 4, 1), ON_OFF),
  setting('gmRing', 'Signaling', '24 GM RNG (group monitor ringer)', bits(s(116), 0, 2), indexed(['OFF', 'IN RANGE', 'ALWAYS'])),
]

/** The settings as edited: the menu values by id, and the texts. */
export interface SettingsEdit {
  callsign: string
  openingText: string
  password: string
  dtmf: string[]
  banks: string[]
  menu: Record<string, number>
}

export type SettingsErrors = Partial<Record<string, string>>

/** The texts written when changed: where each is, what it may hold, and its key in the errors. */
const texts = (edit: SettingsEdit): { key: string; text: string; offset: number; max: number; character: (c: string) => string | null; encode: (text: string) => Uint8Array }[] => [
  { key: 'openingText', text: edit.openingText, offset: OPENING_TEXT, max: NAME_LENGTH, character: nameCharacter, encode: encodeName },
  { key: 'password', text: edit.password, offset: PASSWORD, max: PASSWORD_LENGTH, character: passwordCharacter, encode: (t) => encodeDtmf(t, PASSWORD_LENGTH) },
  ...edit.dtmf.map((text, i) => ({ key: `dtmf.${i}`, text, offset: DTMF + i * DTMF_LENGTH, max: DTMF_LENGTH, character: dtmfCharacter, encode: (t: string) => encodeDtmf(t, DTMF_LENGTH) })),
  ...edit.banks.map((text, i) => ({ key: `banks.${i}`, text, offset: BANKS + i * BANK_SIZE + 2, max: NAME_LENGTH, character: nameCharacter, encode: encodeName })),
]

export const readSettingsEdit = (image: Ft70Image): SettingsEdit => ({
  callsign: decodeCallsign(image.bytes.subarray(CALLSIGN, CALLSIGN + CALLSIGN_LENGTH)),
  openingText: decodeName(image.bytes.subarray(OPENING_TEXT, OPENING_TEXT + NAME_FIELD)).text,
  password: decodeDtmf(image.bytes.subarray(PASSWORD, PASSWORD + PASSWORD_LENGTH)),
  dtmf: Array.from({ length: DTMF_COUNT }, (_, i) => decodeDtmf(image.bytes.subarray(DTMF + i * DTMF_LENGTH, DTMF + (i + 1) * DTMF_LENGTH))),
  banks: Array.from({ length: BANK_COUNT }, (_, i) => decodeName(image.bytes.subarray(BANKS + i * BANK_SIZE + 2, BANKS + (i + 1) * BANK_SIZE)).text),
  menu: Object.fromEntries(MENU_SETTINGS.map((m) => [m.id, m.read(image.bytes)])),
})

/** Checks an edit; a menu value as read (`current`) is accepted even when not in the menu. */
export const validateSettings = (edit: SettingsEdit, current?: SettingsEdit): SettingsErrors => {
  const errors: SettingsErrors = {}
  if (edit.callsign.length > CALLSIGN_LENGTH || ![...edit.callsign].every((c) => CALLSIGN_CHARACTERS.test(c))) {
    errors.callsign = `up to ${CALLSIGN_LENGTH} characters: A–Z, 0–9, "/" and "-"`
  } else if (/^[/-]/.test(edit.callsign)) {
    errors.callsign = 'cannot start with "/" or "-"'
  }
  const before = current && texts(current)
  texts(edit).forEach(({ key, text, max, character }, i) => {
    if (text !== before?.[i]?.text && (text.length > max || [...text].some((c) => character(c) !== c))) {
      errors[key] = `up to ${max} characters the radio can store`
    }
  })
  const locked = (e?: SettingsEdit) => e?.menu.passwordOn === 1 && e.password === ''
  if (locked(edit) && !locked(current)) {
    errors.password = 'enter a password, or set 40 PASSWD to OFF'
  }
  for (const m of MENU_SETTINGS) {
    const value = edit.menu[m.id]
    if (value === undefined || (!isAllowed(m, value) && value !== current?.menu[m.id])) {
      errors[`menu.${m.id}`] = m.values.kind === 'number' ? `${m.values.min} to ${m.values.max}` : 'not a value of this menu'
    }
  }
  return errors
}

/** Writes the changed settings only. Unchanged → the same image. */
export const writeSettings = (image: Ft70Image, edit: SettingsEdit): Result<Ft70Image> => {
  const current = readSettingsEdit(image)
  const errors = validateSettings(edit, current)
  const first = Object.values(errors)[0]
  if (first !== undefined) {
    return fail(first)
  }
  const bytes = image.bytes.slice()
  let changed = false
  if (edit.callsign !== current.callsign) {
    bytes.set(encodeCallsign(edit.callsign), CALLSIGN)
    changed = true
  }
  const before = texts(current)
  texts(edit).forEach(({ text, offset, encode }, i) => {
    if (text !== before[i]?.text) {
      bytes.set(encode(text), offset)
      changed = true
    }
  })
  for (const m of MENU_SETTINGS) {
    const value = edit.menu[m.id]
    if (value !== undefined && value !== current.menu[m.id]) {
      m.write(bytes, value)
      changed = true
    }
  }
  return ok(changed ? { ...image, bytes } : image)
}

export const settingsChanged = (a: Ft70Image, b: Ft70Image): boolean =>
  REGIONS.some(({ offset, length }) => a.bytes.subarray(offset, offset + length).some((byte, i) => byte !== b.bytes[offset + i]))

export const restoreSettings = (image: Ft70Image, source: Ft70Image): Ft70Image =>
  patchImage(image, REGIONS.map(({ offset, length }) => ({ offset, bytes: source.bytes.slice(offset, offset + length) })))
