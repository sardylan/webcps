// Lists of the radio IDs of the DMR users, which a radio looks up to show who is talking. A radio keeps its list
// apart from its other memory and in its own way (<brand>/<radio>/codec/); here it is kept in a CSV file.

import { fail, message, ok, type Message, type Result } from './result'

export const MAX_DMR_ID = 0xffffff

/** What a radio may keep of each entry: everything, or the ID and the callsign only. */
export type ListKind = 'full' | 'simple'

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
    return fail('ids.notList')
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

/** Adds an entry, or puts it in place of the one with the ID `replaced`. The list stays in the order of the IDs. */
export const putRadioId = (list: readonly RadioId[], entry: RadioId, replaced: number | null): Result<RadioId[]> => {
  const others = list.filter(({ dmrId }) => dmrId !== replaced)
  const wrong: Message | null = !isDmrId(entry.dmrId)
    ? message('error.range', { min: 1, max: MAX_DMR_ID })
    : others.some(({ dmrId }) => dmrId === entry.dmrId)
      ? message('ids.taken')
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

/** The entries of the countries; of none, when none is given. */
export const inCountries = (list: readonly RadioId[], countries: ReadonlySet<string>): RadioId[] => list.filter(({ country }) => countries.has(country))

/** Why a list may not fit in the radio, or null; `oldMax` is what an older firmware holds. */
export const limitNote = (count: number, max: number, oldMax = max): Message | null =>
  count > max ? message('ids.tooMany', { max }) : count > oldMax ? message('ids.newFirmware', { max: oldMax, more: max }) : null

/** The countries of the list with the number of their entries, by name. */
export const countriesOf = (list: readonly RadioId[]): [country: string, count: number][] => {
  const counts = new Map<string, number>()
  for (const { country } of list) {
    counts.set(country, (counts.get(country) ?? 0) + 1)
  }
  return [...counts].sort(([a], [b]) => a.localeCompare(b))
}
