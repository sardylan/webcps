import { describe, expect, it } from 'vitest'
import { countriesOf, decodeRadioIds, encodeRadioIds, findRadioIds, followRadioIds, parseRadioIds, putRadioId, radioIdsFile, type RadioId } from './radioIds'

const HEADER = 'RADIO_ID,CALLSIGN,FIRST_NAME,LAST_NAME,CITY,STATE,COUNTRY\n'
const FILE = `${HEADER}2000002,N0CALL,Ann,Example,"Town, North",,Italy\n1000001,N0CALL,Bob,,"The ""Hill""",West,France\n`

const read = (text: string) => {
  const result = parseRadioIds(text)
  if (!result.ok) throw new Error(result.error.key)
  return result.value
}
const ids = (list: readonly RadioId[]) => list.map((entry) => entry.dmrId)

describe('the list of radio IDs', () => {
  const { list } = read(FILE)

  it('is read in the order of the IDs, and saved as it was read', () => {
    expect(ids(list)).toEqual([1000001, 2000002])
    expect(list[0]).toMatchObject({ name: 'Bob', city: 'The "Hill"', state: 'West', country: 'France' })
    expect(list[1]).toMatchObject({ name: 'Ann Example', city: 'Town, North', state: '', country: 'Italy' })
    expect(read(new TextDecoder().decode(radioIdsFile(list)))).toEqual({ list, skipped: 0 })
  })

  it('takes the columns by name, and a file without a header', () => {
    expect(read('\uFEFFcallsign,radio_id\r\nN0CALL,5\r\n').list[0]).toMatchObject({ dmrId: 5, callsign: 'N0CALL', country: '' })
    expect(read('5,N0CALL,Ann Example,Town,West,Italy;').list[0]).toMatchObject({ dmrId: 5, name: 'Ann Example', city: 'Town', country: 'Italy' })
  })

  it('leaves out lines without a valid ID or with a repeated one, and refuses other files', () => {
    expect(read(`${HEADER}5,N0CALL\n5,OTHER\n0,N0CALL\n16777216,N0CALL\nx,N0CALL\n\n`)).toMatchObject({ list: [{ dmrId: 5, callsign: 'N0CALL' }], skipped: 4 })
    expect(parseRadioIds('').ok).toBe(false)
    expect(parseRadioIds('name,town\nAnn,Town').ok).toBe(false)
  })

  it('is the same in the radio, up to the end of the list', () => {
    const entries = list.map((entry) => ({ ...entry, city: 'Town' }))
    const bytes = encodeRadioIds(entries, 'full')
    expect(bytes).toHaveLength(256)
    expect([...bytes.subarray(0, 10)]).toEqual([0x41, 0x42, 0x0f, ...new TextEncoder().encode('N0CALL,')])
    expect(decodeRadioIds(bytes)).toEqual({ kind: 'full', list: entries })
    // Zeros, erased memory, or an older list after it.
    for (const rest of [new Uint8Array(256), new Uint8Array(256).fill(0xff), bytes]) {
      expect(decodeRadioIds(Uint8Array.of(...bytes, ...rest)).list).toEqual(entries)
    }
    expect(decodeRadioIds(new Uint8Array(2048).fill(0xff)).list).toEqual([])
  })

  it('fits the texts in the radio', () => {
    const [entry] = decodeRadioIds(encodeRadioIds([{ ...list[1]!, name: 'Zoë 名', country: 'x'.repeat(200) }], 'full')).list
    expect(entry).toMatchObject({ callsign: 'N0CALL', name: 'Zoe ', city: 'Town  North' })
    expect(entry?.country).toMatch(/^x+$/)
  })

  it('has a simple kind with only the callsigns', () => {
    // The first byte of the second ID is a comma as text.
    const entries = [{ ...list[0]!, dmrId: 5 }, { ...list[1]!, dmrId: 0x12c, callsign: 'N0CALL-TOO-LONG' }]
    const bytes = encodeRadioIds(entries, 'simple')
    expect([...bytes]).toEqual([5, 0, 0, ...new TextEncoder().encode('N0CALL'), ...new Uint8Array(7), 0x2c, 1, 0, ...new TextEncoder().encode('N0CALL-TOO-L'), 0])
    const read = decodeRadioIds(Uint8Array.of(...bytes, ...new Uint8Array(2016)))
    expect(read.kind).toBe('simple')
    expect(read.list.map((e) => [e.dmrId, e.callsign, e.name])).toEqual([[5, 'N0CALL', ''], [0x12c, 'N0CALL-TOO-L', '']])
  })

  it('is followed to its end while it arrives', () => {
    for (const kind of ['full', 'simple'] as const) {
      const inPage = kind === 'full' ? 16 : 128
      const pageFrom = (first: number, count: number, rest = 0) => {
        const page = new Uint8Array(2048).fill(rest)
        page.set(encodeRadioIds(Array.from({ length: count }, (_, i) => ({ ...list[0]!, dmrId: first + i })), kind))
        return page
      }
      const follow = (...pages: Uint8Array[]) => {
        const next = followRadioIds()
        return pages.map((page) => next(page))
      }
      expect(follow(pageFrom(1000, inPage), pageFrom(2000, 3))).toEqual(['more', 'end'])
      expect(follow(pageFrom(1000, 1, 0xff))).toEqual(['end'])
      // An older list right after a full page, erased memory, and no list.
      expect(follow(pageFrom(1000, inPage), pageFrom(500, inPage))).toEqual(['more', 'end'])
      expect(follow(pageFrom(1000, inPage), new Uint8Array(2048).fill(0xff))).toEqual(['more', 'end'])
      expect(follow(new Uint8Array(2048))).toEqual(['end'])
      // One wrong bit in an ID, up or down, or an ID lost.
      for (const [at, value] of [[2, 0x40], [1, 0], [0, 0]] as const) {
        const page = pageFrom(1000, inPage)
        page[at + (2048 / inPage) * 5] = value
        if (at === 0) page[1 + (2048 / inPage) * 5] = 0
        expect(follow(page)).toEqual(['damaged'])
      }
    }
  })

  it('takes, changes and refuses entries', () => {
    const entry = { ...list[0]!, dmrId: 1500000 }
    const put = (id: number, replaced: number | null) => {
      const result = putRadioId(list, { ...entry, dmrId: id }, replaced)
      return result.ok ? ids(result.value) : result.error.key
    }
    expect(put(1500000, null)).toEqual([1000001, 1500000, 2000002])
    expect(put(3000000, 1000001)).toEqual([2000002, 3000000])
    expect(put(1000001, 1000001)).toEqual([1000001, 2000002])
    expect(put(2000002, 1000001)).toBe('radioddity/gd88:ids.taken')
    expect(put(Number.NaN, null)).toBe('error.range')
    expect(put(16777216, null)).toBe('error.range')
  })

  it('is searched by ID, text and country', () => {
    const find = (search: string, ...countries: string[]) => ids(findRadioIds(list, search, new Set(countries)))
    expect(find('')).toEqual([1000001, 2000002])
    expect(find('200')).toEqual([2000002])
    expect(find(' ann exa')).toEqual([2000002])
    expect(find('n0call', 'France')).toEqual([1000001])
    expect(countriesOf(list)).toEqual([['France', 1], ['Italy', 1]])
  })
})
