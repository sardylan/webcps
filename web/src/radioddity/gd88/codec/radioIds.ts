// The list of the radio IDs of the DMR users, which the radio looks up to show who is talking. The radio
// keeps it apart from its other memory, so it is not in the image: here it is a CSV file, as radioid.net
// gives it.

import { fail, message, ok, type Message, type Result } from '../../../codec/result'
import { MAX_DMR_ID } from './contact'

/** The IDs the radio holds with the firmware of February 2025 or later, and with an older one. */
export const MAX_RADIO_IDS = 500_000
export const OLD_MAX_RADIO_IDS = 300_000

export interface RadioId {
  dmrId: number
  callsign: string
  firstName: string
  lastName: string
  city: string
  state: string
  country: string
}

type TextField = Exclude<keyof RadioId, 'dmrId'>

const HEADER = ['RADIO_ID', 'CALLSIGN', 'FIRST_NAME', 'LAST_NAME', 'CITY', 'STATE', 'COUNTRY'] as const
export const TEXT_FIELDS = ['callsign', 'firstName', 'lastName', 'city', 'state', 'country'] as const satisfies readonly TextField[]
/** A file without a header, as the radio's manual describes it: the whole name is in one column. */
const PLAIN_COLUMNS = [0, 1, 2, -1, 3, 4, 5]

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
  const named = HEADER.map((name) => first.findIndex((cell) => cell.toUpperCase() === name))
  const hasHeader = named[0] !== -1 && named[1] !== -1
  if (!hasHeader && !(first.length >= 2 && isDmrId(Number(first[0])))) {
    return fail('radioddity/gd88:ids.notList')
  }
  const columns = hasHeader ? named : PLAIN_COLUMNS
  const found = new Map<number, RadioId>()
  let skipped = 0
  for (let i = hasHeader ? 1 : 0; i < lines.length; i++) {
    const line = lines[i]?.trim() ?? ''
    if (line === '') {
      continue
    }
    const cells = cellsOf(hasHeader ? line : line.replace(/;$/, ''))
    const cell = (column: number): string => cells[columns[column] ?? -1]?.trim() ?? ''
    const dmrId = Number(cell(0))
    if (!isDmrId(dmrId) || found.has(dmrId)) {
      skipped++
      continue
    }
    found.set(dmrId, { dmrId, callsign: cell(1), firstName: cell(2), lastName: cell(3), city: cell(4), state: cell(5), country: cell(6) })
  }
  return ok({ list: [...found.values()].sort((a, b) => a.dmrId - b.dmrId), skipped })
}

const quoted = (cell: string): string => (/[",\r\n]/.test(cell) ? `"${cell.replaceAll('"', '""')}"` : cell)

/** Makes a CSV file with the columns of radioid.net. */
export const radioIdsFile = (list: readonly RadioId[]): Uint8Array =>
  new TextEncoder().encode(
    [HEADER.join(','), ...list.map((entry) => [String(entry.dmrId), ...TEXT_FIELDS.map((field) => quoted(entry[field]))].join(',')), ''].join('\n'),
  )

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
            `${entry.callsign}\n${entry.firstName} ${entry.lastName}\n${entry.city}\n${entry.state}`.toLowerCase().includes(text)),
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
