// The list of the radio IDs of the DMR users, which the radio looks up to show who is talking. The radio
// keeps it apart from its other memory, so it is not in the image: it is read and written on its own, and
// kept in a CSV file.
//
// In the radio the entries are in the order of the IDs, and of one of two kinds: a full one has 128 bytes,
// the ID (3 bytes, little-endian) and "callsign,name,city,state,country"; a simple one has 16, the ID and
// the callsign. Both are filled with zeros. Nothing tells the kind, seen from the commas, nor how many
// there are: the list ends where the IDs stop growing.

import { fail, message, ok, type Message, type Result } from '../../../codec/result'
import { MAX_DMR_ID } from './contact'
import { numberBytes, readNumber } from './image'

/** The IDs the radio holds with the firmware of February 2025 or later, and with an older one. */
export const MAX_RADIO_IDS = 500_000
export const OLD_MAX_RADIO_IDS = 300_000

export interface RadioId {
  dmrId: number
  callsign: string
  name: string
  city: string
  state: string
  country: string
}

type TextField = Exclude<keyof RadioId, 'dmrId'>

const HEADER = ['RADIO_ID', 'CALLSIGN', 'NAME', 'CITY', 'STATE', 'COUNTRY'] as const
/** Other files have the name in two columns. */
const NAME_COLUMNS = ['FIRST_NAME', 'LAST_NAME'] as const
export const TEXT_FIELDS = ['callsign', 'name', 'city', 'state', 'country'] as const satisfies readonly TextField[]

export type ListKind = 'full' | 'simple'
export const ENTRY_LENGTHS: Readonly<Record<ListKind, number>> = { full: 128, simple: 16 }
const ID_LENGTH = 3

/** The cells of a line; a quoted cell may hold commas, but not a line break. */
const cellsOf = (line: string): string[] =>
  line.includes('"')
    ? [...line.matchAll(/(?:^|,)(?:"((?:[^"]|"")*)"[^,]*|([^,]*))/g)].map((m) => m[1]?.replaceAll('""', '"') ?? m[2] ?? '')
    : line.split(',')

const isDmrId = (id: number): boolean => Number.isInteger(id) && id >= 1 && id <= MAX_DMR_ID

/** Reads a CSV file. `skipped` counts the lines without a valid ID, or with one already found. */
export const parseRadioIds = (text: string): Result<{ list: RadioId[]; skipped: number }> => {
  const lines = text.replace(/^\uFEFF/, '').split(/\r\n|\n|\r/)
  const first = cellsOf(lines[0] ?? '').map((cell) => cell.trim())
  const columnOf = (name: string): number => first.findIndex((cell) => cell.toUpperCase() === name)
  const named = HEADER.map(columnOf)
  const names = NAME_COLUMNS.map(columnOf)
  const hasHeader = named[0] !== -1 && named[1] !== -1
  if (!hasHeader && !(first.length >= 2 && isDmrId(Number(first[0])))) {
    return fail('radioddity/gd88:ids.notList')
  }
  // A file without a header, as the radio's manual describes it, has the same columns in this order.
  const columns = hasHeader ? named : HEADER.map((_, i) => i)
  const found = new Map<number, RadioId>()
  let skipped = 0
  for (let i = hasHeader ? 1 : 0; i < lines.length; i++) {
    const line = lines[i]?.trim() ?? ''
    if (line === '') {
      continue
    }
    const cells = cellsOf(hasHeader ? line : line.replace(/;$/, ''))
    const at = (column = -1): string => cells[column]?.trim() ?? ''
    const cell = (column: number): string => at(columns[column])
    const dmrId = Number(cell(0))
    if (!isDmrId(dmrId) || found.has(dmrId)) {
      skipped++
      continue
    }
    found.set(dmrId, { dmrId, callsign: cell(1), name: cell(2) || names.map(at).join(' ').trim(), city: cell(3), state: cell(4), country: cell(5) })
  }
  return ok({ list: [...found.values()].sort((a, b) => a.dmrId - b.dmrId), skipped })
}

const quoted = (cell: string): string => (/[",\r\n]/.test(cell) ? `"${cell.replaceAll('"', '""')}"` : cell)

/** Makes a CSV file. */
export const radioIdsFile = (list: readonly RadioId[]): Uint8Array =>
  new TextEncoder().encode(
    [HEADER.join(','), ...list.map((entry) => [String(entry.dmrId), ...TEXT_FIELDS.map((field) => quoted(entry[field]))].join(',')), ''].join('\n'),
  )

const textOf = (bytes: Uint8Array): string => {
  const end = bytes.indexOf(0)
  return String.fromCharCode(...(end < 0 ? bytes : bytes.subarray(0, end)))
}

/** The kind of a list, by its first entry. */
const kindOf = (bytes: Uint8Array): ListKind => (textOf(bytes.subarray(ID_LENGTH, ENTRY_LENGTHS.full)).includes(',') ? 'full' : 'simple')

/** The list in the radio's memory, up to its end; what follows is not part of it. */
export const decodeRadioIds = (bytes: Uint8Array): { kind: ListKind; list: RadioId[] } => {
  const kind = kindOf(bytes)
  const length = ENTRY_LENGTHS[kind]
  const list: RadioId[] = []
  let last = 0
  for (let at = 0; at + length <= bytes.length; at += length) {
    const dmrId = readNumber(bytes, at, ID_LENGTH)
    if (dmrId <= last || dmrId === MAX_DMR_ID) {
      break
    }
    last = dmrId
    const [callsign = '', name = '', city = '', state = '', ...country] = textOf(bytes.subarray(at + ID_LENGTH, at + length)).split(',')
    list.push({ dmrId, callsign, name, city, state, country: country.join(',') })
  }
  return { kind, list }
}

/**
 * Follows a list while its pages arrive, to tell where it ends. The rest of its last page is blank, so an
 * ID out of order in the middle of a page is an error of the cable.
 */
export const followRadioIds = (): ((page: Uint8Array) => 'more' | 'end' | 'damaged') => {
  let length = 0
  let last = 0
  return (page) => {
    length ||= ENTRY_LENGTHS[kindOf(page)]
    for (let at = 0; at < page.length; at += length) {
      const entry = page.subarray(at, at + length)
      const dmrId = readNumber(entry, 0, ID_LENGTH)
      if (dmrId <= last || dmrId === MAX_DMR_ID) {
        return at === 0 || entry.every((byte) => byte === 0) || entry.every((byte) => byte === 0xff) ? 'end' : 'damaged'
      }
      last = dmrId
    }
    return 'more'
  }
}

/** ASCII only: accents are dropped, and so is what has no such letter. */
const plain = (text: string): string => text.normalize('NFD').replace(/[^ -~]/g, '')

/** The list as the radio keeps it, entries only. The commas separate the texts, so they become spaces. */
export const encodeRadioIds = (list: readonly RadioId[], kind: ListKind): Uint8Array => {
  const length = ENTRY_LENGTHS[kind]
  const bytes = new Uint8Array(list.length * length)
  list.forEach((entry, i) => {
    const texts = (kind === 'simple' ? (['callsign'] as const) : TEXT_FIELDS).map((field) =>
      field === 'country' ? plain(entry[field]) : plain(entry[field]).replaceAll(',', ' '),
    )
    bytes.set(numberBytes(entry.dmrId, ID_LENGTH), i * length)
    // A zero is left after a simple entry, where the next ID could look like text.
    const room = length - ID_LENGTH - (kind === 'simple' ? 1 : 0)
    bytes.set(new TextEncoder().encode(texts.join(',').slice(0, room)), i * length + ID_LENGTH)
  })
  return bytes
}

/** Adds an entry, or puts it in place of the one with the ID `replaced`. The list stays in the order of the IDs. */
export const putRadioId = (list: readonly RadioId[], entry: RadioId, replaced: number | null): Result<RadioId[]> => {
  const others = list.filter(({ dmrId }) => dmrId !== replaced)
  const wrong: Message | null = !isDmrId(entry.dmrId)
    ? message('error.range', { min: 1, max: MAX_DMR_ID })
    : others.some(({ dmrId }) => dmrId === entry.dmrId)
      ? message('radioddity/gd88:ids.taken')
      : null
  if (wrong) {
    return fail(wrong)
  }
  const at = others.findIndex(({ dmrId }) => dmrId > entry.dmrId)
  return ok(others.toSpliced(at < 0 ? others.length : at, 0, entry))
}

/** The entries of any of the countries (of all, when none is given) whose ID starts with the text, or that hold it. */
export const findRadioIds = (list: readonly RadioId[], search: string, countries: ReadonlySet<string>): readonly RadioId[] => {
  const text = search.trim().toLowerCase()
  return text === '' && countries.size === 0
    ? list
    : list.filter(
        (entry) =>
          (countries.size === 0 || countries.has(entry.country)) &&
          (text === '' ||
            String(entry.dmrId).startsWith(text) ||
            `${entry.callsign}\n${entry.name}\n${entry.city}\n${entry.state}`.toLowerCase().includes(text)),
      )
}

/** The countries of the list with the number of their entries, by name. */
export const countriesOf = (list: readonly RadioId[]): [country: string, count: number][] => {
  const counts = new Map<string, number>()
  for (const { country } of list) {
    counts.set(country, (counts.get(country) ?? 0) + 1)
  }
  return [...counts].sort(([a], [b]) => a.localeCompare(b))
}
