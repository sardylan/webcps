// Test helper: made-up FTM-100D backups. Nothing comes from a real radio. The bytes are written
// out rather than encoded with the codec, so that the tests check the codec against them.
import { NAME_PAD } from './charset'

const FULL_SIZE = 76_800
const CHANNELS = 0x0800
const NAMES = 0x48c0
const SLOTS = 1036

const bytesOf = (hex: string): number[] => hex.split(' ').map((b) => Number.parseInt(b, 16))
const ascii = (text: string): number[] => [...text].map((c) => c.charCodeAt(0))

const NAME_CODES = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz'
const nameField = (text: string): number[] =>
  [...text.padEnd(8, '\0')].map((c) => (c === '\0' ? NAME_PAD : c === '-' ? 0x4a : c === ' ' ? 0x64 : NAME_CODES.indexOf(c)))

/** A slot never programmed: 144.000 MHz, not in use, no name. */
const EMPTY = bytesOf('01 00 01 44 00 04 00 00 00 0C 00 0F 00 0C 00 00')

/** A slot with bits and a name character of unknown meaning, which must be kept as read. */
export const ODD_SLOT = 700

/** The programmed slots: one on side A, ten on side B. */
const PROGRAMMED: readonly [slot: number, name: number[], record: string][] = [
  // 145.500 MHz, no name
  [0, nameField(''), '81 00 01 45 50 04 00 00 00 0C 00 0F 00 0C 00 00'],
  // 145.550 MHz simplex, low power
  [518, nameField('Simp V1'), '81 00 01 45 55 04 00 00 00 8C 00 8F 00 0C 00 00'],
  // 145.625 and 145.6275 MHz, −600 kHz; the second with tone squelch 88.5 Hz
  [557, nameField('RPT 1'), '81 02 81 45 62 04 00 00 00 0C 00 8F 00 0C 00 00'],
  [558, nameField('RPT 2'), '81 02 C1 45 62 24 00 00 00 08 00 8F 00 0C 00 00'],
  // 145.900 MHz, TX 437.490…437.530 MHz, tone 141.3 Hz on TX, skipped
  ...['49', '50', '51', '52', '53'].map((tx, i): [number, number[], string] => [
    642 + i,
    nameField(`SAT-1  ${i + 1}`),
    `A1 04 01 45 90 14 04 37 ${tx} 16 00 8F 00 0C 00 00`,
  ]),
  // 433.500 MHz: every bit of unknown meaning set, a second code for "no fine offset" (9), and
  // a name holding an unknown character
  [ODD_SLOT, [0x0a, 0x50, 0x0b, ...new Array<number>(5).fill(NAME_PAD)], '9B C8 94 33 50 07 00 00 00 0C 00 EF 00 64 A5 5A'],
  // The last slot, a PMS limit: 146.000 MHz
  [1035, nameField('LAST'), '81 00 01 46 00 04 00 00 00 0C 00 8F 00 0C 00 00'],
]

const SETTINGS: readonly [offset: number, bytes: number[]][] = [
  [0x0a8, [0x04]], // time zone, UTC +2:00
  [0x0af, [21]], // GPS datum, WGS-84
  [0x0b4, [0x03]], // GPS log off, with an interval kept
  [0x0b9, bytesOf('81 45 37')], // preset frequency, 145.375 MHz
  [0x0c4, [3]], // active bands: UHF on side A, VHF on side B
  [0x0d4, [1]],
  [0x0ee, [1]], // AMS TX mode, TX MANUAL
  // VFO frequencies of the five bands, side A then side B
  ...[0x100, 0x150].flatMap((side) =>
    ['01 18 00', '01 44 00', '03 00 00', '04 33 55', '04 80 00'].map((f, band): [number, number[]] => [side + band * 16 + 2, bytesOf(f)]),
  ),
  [0x2b8, ascii('N0CALL/100')], // digital callsign
  [0x2c5, [3]], // LCD brightness 4
  [0x2c7, [3]], // MIC gain, HIGH
  [0x2c9, [3]], // LCD contrast 0
  [0x2ca, [4, 46, 4, 46]], // pager codes 5, 47, 5, 47
  [0x2df, [5]], // digital popup, 10 s
  [0x508, [...ascii('N0CALL'), 9]], // APRS callsign and SSID
  [0x510, bytesOf('00 41 54 00 FA')], // 41° 54.250′ N
  [0x515, bytesOf('11 23 45 02 9E')], // 123° 45.670′ W
  [0x522, ascii('/>/R/-YY')], // symbols
  [0x52f, [10, 5]], // beacon rate limit and low speed
  [0x533, [0x4c]], // beacon TX ON, with other flags
  [0x538, [0x3f]], // APRS filter: all but OTHER
  [0x541, [1]], // position set, MANUAL
  [0x547, [3, 2]], // TX delay 250 ms; COM output, PACKET
  [0x54a, [1, ...[0, 1, 2].flatMap(() => [5, 70, 30, 120, 28, 26, 30])]], // SmartBeaconing, TYPE 1
]

/** Model code, two fixed bytes, a made-up version; then the sum of the first 127 bytes. */
const setHeader = (bytes: Uint8Array) => {
  bytes.set([...ascii('AH048$'), 1, 0, 2, 3, 4])
  bytes[127] = bytes.subarray(0, 127).reduce((s, b) => s + b, 0) & 0xff
}

/** A full backup (CLN…), with the channels and settings above. */
export const fullBackup = (): Uint8Array => {
  const bytes = new Uint8Array(FULL_SIZE)
  setHeader(bytes)
  SETTINGS.forEach(([offset, value]) => bytes.set(value, offset))
  for (let slot = 0; slot < SLOTS; slot++) {
    bytes.set(EMPTY, CHANNELS + slot * 16)
    bytes.set(nameField(''), NAMES + slot * 8)
  }
  PROGRAMMED.forEach(([slot, name, record]) => {
    bytes.set(bytesOf(record), CHANNELS + slot * 16)
    bytes.set(name, NAMES + slot * 8)
  })
  return bytes
}

/** A memory backup (MEM…): the same channels, stored from 0x200. */
export const memoryBackup = (): Uint8Array => {
  const bytes = new Uint8Array(25_600)
  setHeader(bytes)
  bytes.set(fullBackup().subarray(CHANNELS, CHANNELS + bytes.length - 0x200), 0x200)
  return bytes
}

/** A setup backup (SYS…): no channels. */
export const setupBackup = (): Uint8Array => {
  const bytes = new Uint8Array(1_024)
  setHeader(bytes)
  return bytes
}

/** A full image whose 128-byte blocks all differ, so that one out of place in a transfer shows. */
export const distinctBlocks = (): Uint8Array => {
  const bytes = Uint8Array.from({ length: FULL_SIZE }, (_, i) => {
    const block = i >> 7
    return i % 128 === 0 ? block & 0xff : i % 128 === 1 ? block >> 8 : (i * 7 + block) & 0xff
  })
  bytes.fill(0, 0, 128)
  setHeader(bytes)
  return bytes
}
