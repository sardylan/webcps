// Radio settings of a full image (doc/analysis/FTM100D/ftm100d-dat-format.md §5; the
// Setup-menu settings are in menuSettings.ts). The settings below SETTINGS_END that are edited here
// can be changed; many more are shown read-only; every other byte is kept as read.

import { decodeFrequency, formatMhz } from './frequency'
import { patchImage, type RadioImage } from './image'
import { isAllowed, MENU_SETTINGS } from './menuSettings'
import { fail, ok, type Result } from '../../../codec/result'

/** Settings are below the channel records, in the setup blocks of a full image. */
export const SETTINGS_END = 0x0800

const DIGITAL_CALLSIGN = 0x2b8
export const DIGITAL_CALLSIGN_LENGTH = 10
/** Filler of an unset digital callsign (the reference copy at 0x7D38 is all 0xFF). */
const DIGITAL_PAD = 0xff

const APRS_CALLSIGN = 0x508
export const APRS_CALLSIGN_LENGTH = 6
const APRS_SSID = 0x50e
/** Filler of an unset APRS callsign, and the SSID value "none". */
const APRS_PAD = 0xca

const SYMBOLS = 0x522
export const SYMBOL_COUNT = 4

const SMART_BEACONING = 0x54b
export const SMART_PROFILE_COUNT = 3

/** The seven values of a SmartBeaconing profile, in stored order, with the APRS manual's ranges. */
export const SMART_FIELDS: readonly { key: string; label: string; unit: string; min: number; max: number }[] = [
  { key: 'lowSpeed', label: 'Low speed', unit: '', min: 2, max: 30 },
  { key: 'highSpeed', label: 'High speed', unit: '', min: 3, max: 90 },
  { key: 'slowRate', label: 'Slow rate', unit: 'min', min: 1, max: 100 },
  { key: 'fastRate', label: 'Fast rate', unit: 's', min: 10, max: 180 },
  { key: 'turnAngle', label: 'Turn angle', unit: '°', min: 5, max: 90 },
  { key: 'turnSlope', label: 'Turn slope', unit: '', min: 1, max: 255 },
  { key: 'turnTime', label: 'Turn time', unit: 's', min: 5, max: 180 },
]

/** The settings that can be changed. */
export interface SettingsEdit {
  /** MY CALLSIGN (DIGITAL), menu 14-1: up to 10 characters. */
  digitalCallsign: string
  /** MY CALLSIGN (APRS), menu 10-16: up to 6 characters. */
  aprsCallsign: string
  /** SSID 1–15, or null for none. */
  aprsSsid: number | null
  /** MY SYMBOL, menu 10-21: ICON 1–3 and USER, two characters each (table, symbol). */
  symbols: string[]
  /** SmartBeaconing, menu 10-23: three profiles of seven values (SMART_FIELDS). */
  smartBeaconing: number[][]
  /** The Setup-menu settings (menuSettings.ts), by id. */
  menu: Record<string, number>
}

export type SettingsErrors = Partial<Record<string, string>>

const ascii = (bytes: Uint8Array, pad: number): string =>
  String.fromCharCode(...[...bytes].filter((b) => b !== pad))

const byte = (image: RadioImage, offset: number): number => image.bytes[offset] ?? 0

const slice = (image: RadioImage, offset: number, length: number): Uint8Array =>
  image.bytes.subarray(offset, offset + length)

/** True when the image holds the setup blocks (only a full image does). */
export const hasSettings = (image: RadioImage): boolean => image.layout.kind === 'full'

export const readSettingsEdit = (image: RadioImage): SettingsEdit => ({
  digitalCallsign: ascii(slice(image, DIGITAL_CALLSIGN, DIGITAL_CALLSIGN_LENGTH), DIGITAL_PAD),
  aprsCallsign: ascii(slice(image, APRS_CALLSIGN, APRS_CALLSIGN_LENGTH), APRS_PAD),
  aprsSsid: byte(image, APRS_SSID) === APRS_PAD ? null : byte(image, APRS_SSID),
  symbols: Array.from({ length: SYMBOL_COUNT }, (_, i) => ascii(slice(image, SYMBOLS + 2 * i, 2), -1)),
  smartBeaconing: Array.from({ length: SMART_PROFILE_COUNT }, (_, p) => [
    ...slice(image, SMART_BEACONING + p * SMART_FIELDS.length, SMART_FIELDS.length),
  ]),
  menu: Object.fromEntries(MENU_SETTINGS.map((m) => [m.id, m.read(image.bytes)])),
})

const DIGITAL_CHARACTERS = /^[A-Z0-9/-]*$/
const APRS_CHARACTERS = /^[A-Z0-9]*$/
const SYMBOL_CHARACTERS = /^[\x21-\x7e]{2}$/

/**
 * Checks an edit. `current` is the edit as read: a menu value the radio holds is accepted as is
 * even if it is not one of the known options.
 */
export const validateSettings = (edit: SettingsEdit, current?: SettingsEdit): SettingsErrors => {
  const errors: SettingsErrors = {}
  MENU_SETTINGS.forEach((m) => {
    const value = edit.menu[m.id]
    if (value === undefined || (!isAllowed(m, value) && value !== current?.menu[m.id])) {
      errors[`menu.${m.id}`] =
        m.values.kind === 'number' ? `${m.values.min} to ${m.values.max}` : 'not one of the options'
    }
  })
  if (edit.digitalCallsign.length > DIGITAL_CALLSIGN_LENGTH || !DIGITAL_CHARACTERS.test(edit.digitalCallsign)) {
    errors.digitalCallsign = `up to ${DIGITAL_CALLSIGN_LENGTH} characters: A–Z, 0–9, "/" and "-"`
  }
  if (edit.aprsCallsign.length > APRS_CALLSIGN_LENGTH || !APRS_CHARACTERS.test(edit.aprsCallsign)) {
    errors.aprsCallsign = `up to ${APRS_CALLSIGN_LENGTH} characters: A–Z and 0–9`
  }
  if (edit.aprsSsid !== null && !(Number.isInteger(edit.aprsSsid) && edit.aprsSsid >= 1 && edit.aprsSsid <= 15)) {
    errors.aprsSsid = 'none, or 1 to 15'
  }
  edit.symbols.forEach((symbol, i) => {
    if (!SYMBOL_CHARACTERS.test(symbol)) {
      errors[`symbols.${i}`] = 'two characters: table ("/" or "\\") and symbol'
    }
  })
  edit.smartBeaconing.forEach((profile, p) =>
    SMART_FIELDS.forEach((field, f) => {
      const value = profile[f]
      if (value === undefined || !Number.isInteger(value) || value < field.min || value > field.max) {
        errors[`smartBeaconing.${p}.${f}`] = `${field.min} to ${field.max}`
      }
    }),
  )
  return errors
}

const padded = (text: string, length: number, pad: number): Uint8Array => {
  const bytes = new Uint8Array(length).fill(pad)
  bytes.set([...text].map((c) => c.charCodeAt(0)))
  return bytes
}

/**
 * Writes the changed settings. A value equal to the one read keeps its bytes as they are, so
 * saving without changes never touches the image.
 */
export const writeSettings = (image: RadioImage, edit: SettingsEdit): Result<RadioImage> => {
  if (!hasSettings(image)) {
    return fail('only a full image holds the radio settings')
  }
  const current = readSettingsEdit(image)
  const errors = Object.entries(validateSettings(edit, current))
  const first = errors[0]
  if (first) {
    return fail(`${first[0]}: ${first[1]}`)
  }
  const patches: { offset: number; bytes: Uint8Array }[] = []
  if (edit.digitalCallsign !== current.digitalCallsign) {
    patches.push({
      offset: DIGITAL_CALLSIGN,
      bytes: padded(edit.digitalCallsign, DIGITAL_CALLSIGN_LENGTH, DIGITAL_PAD),
    })
  }
  if (edit.aprsCallsign !== current.aprsCallsign) {
    patches.push({ offset: APRS_CALLSIGN, bytes: padded(edit.aprsCallsign, APRS_CALLSIGN_LENGTH, APRS_PAD) })
  }
  if (edit.aprsSsid !== current.aprsSsid) {
    patches.push({ offset: APRS_SSID, bytes: Uint8Array.of(edit.aprsSsid ?? APRS_PAD) })
  }
  edit.symbols.forEach((symbol, i) => {
    if (symbol !== current.symbols[i]) {
      patches.push({ offset: SYMBOLS + 2 * i, bytes: padded(symbol, 2, 0) })
    }
  })
  edit.smartBeaconing.forEach((profile, p) => {
    if (profile.some((value, f) => value !== current.smartBeaconing[p]?.[f])) {
      patches.push({ offset: SMART_BEACONING + p * SMART_FIELDS.length, bytes: Uint8Array.from(profile) })
    }
  })
  // Menu settings share bytes, so they are written one after the other on a copy of the block.
  const menuChanged = MENU_SETTINGS.filter((m) => edit.menu[m.id] !== current.menu[m.id])
  if (menuChanged.length > 0) {
    const block = slice(image, 0, SETTINGS_END).slice()
    menuChanged.forEach((m) => m.write(block, edit.menu[m.id] ?? 0))
    patches.unshift({ offset: 0, bytes: block })
  }
  return ok(patches.length === 0 ? image : patchImage(image, patches))
}

/** True when any setting byte differs between two full images. */
export const settingsChanged = (a: RadioImage, b: RadioImage): boolean =>
  hasSettings(a) && hasSettings(b) && slice(a, 0, SETTINGS_END).some((v, i) => v !== b.bytes[i])

/** Puts back the settings of another image (the loaded file); channels stay as they are. */
export const restoreSettings = (image: RadioImage, source: RadioImage): RadioImage =>
  patchImage(image, [{ offset: 0, bytes: slice(source, 0, SETTINGS_END).slice() }])

/** A setting shown but not changed yet. */
export interface ShownSetting {
  label: string
  value: string
  /** Where it is, for example "0x2C5" or "0x0E3 bit 0". */
  where: string
}

export interface ShownGroup {
  title: string
  settings: ShownSetting[]
}

const hex = (offset: number): string => `0x${offset.toString(16).toUpperCase().padStart(3, '0')}`

const option = (options: readonly string[], value: number): string => options[value] ?? `code ${value}`

const BANDS = ['airband (108–137 MHz)', 'VHF (137–174 MHz)', '174–400 MHz', 'UHF (400–480 MHz)', '480 MHz and up']

const BCD = (b: number): number => (b >> 4) * 10 + (b & 0x0f)

/**
 * A manual position: bit 4 of the first byte is the hemisphere, its low
 * nibble the hundreds of degrees (longitude); then degrees BCD, minutes BCD and a 16-bit count of
 * thousandths of a minute.
 */
const position = (image: RadioImage, offset: number, hemispheres: string): string => {
  const first = byte(image, offset)
  const degrees = (first & 0x0f) * 100 + BCD(byte(image, offset + 1))
  const thousandths = (byte(image, offset + 3) << 8) | byte(image, offset + 4)
  const minutes = `${BCD(byte(image, offset + 2))}`.padStart(2, '0')
  return `${degrees}° ${minutes}.${`${Math.floor(thousandths / 10)}`.padStart(2, '0')}′ ${hemispheres[(first >> 4) & 1]}`
}

/**
 * The settings shown read-only: the operating state (changing it means keeping the copies at
 * 0x080-0x09F in step), the manual position and the WIRES-X preset frequency.
 */
export const shownSettings = (image: RadioImage): ShownGroup[] => {
  const at = (offset: number): number => byte(image, offset)
  const one = (label: string, offset: number, value: string): ShownSetting => ({ label, value, where: hex(offset) })
  const frequency = (offset: number): string => `${formatMhz(decodeFrequency(slice(image, offset, 3)))} MHz`
  const vfo = (side: 'A' | 'B', base: number): ShownSetting[] =>
    [0, 1, 2, 3, 4].map((band) => one(`VFO ${side}, ${BANDS[band]}`, base + band * 16, frequency(base + band * 16 + 2)))
  return [
    {
      title: 'Operating state',
      settings: [
        one('Active band, side A', 0x0c4, option(BANDS, at(0x0c4))),
        one('Active band, side B', 0x0d4, option(BANDS, at(0x0d4))),
        ...vfo('A', 0x100),
        ...vfo('B', 0x150),
      ],
    },
    {
      title: 'Position and WIRES-X',
      settings: [
        {
          label: '10-20 My position',
          value: `${position(image, 0x510, 'NS')}, ${position(image, 0x515, 'EW')}`,
          where: `${hex(0x510)}–${hex(0x519)}`,
        },
        one('7-1 WIRES-X preset frequency', 0x0b9, frequency(0x0b9)),
      ],
    },
  ]
}
