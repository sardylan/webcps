import { describe, expect, it } from 'vitest'
import { countriesOf, findRadioIds, inCountries, limitNote, parseRadioIds, putRadioId, radioIdsFile, type RadioId } from './radioIds'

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

  it('takes, changes and refuses entries', () => {
    const entry = { ...list[0]!, dmrId: 1500000 }
    const put = (id: number, replaced: number | null) => {
      const result = putRadioId(list, { ...entry, dmrId: id }, replaced)
      return result.ok ? ids(result.value) : result.error.key
    }
    expect(put(1500000, null)).toEqual([1000001, 1500000, 2000002])
    expect(put(3000000, 1000001)).toEqual([2000002, 3000000])
    expect(put(1000001, 1000001)).toEqual([1000001, 2000002])
    expect(put(2000002, 1000001)).toBe('ids.taken')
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

  it('is made of some countries only', () => {
    expect(ids(inCountries(list, new Set(['Italy'])))).toEqual([2000002])
    expect(ids(inCountries(list, new Set(['Italy', 'France'])))).toEqual([1000001, 2000002])
    expect(inCountries(list, new Set())).toEqual([])
  })

  it('is compared with what the radio holds', () => {
    expect(limitNote(5, 5)).toBeNull()
    expect(limitNote(6, 5)?.key).toBe('ids.tooMany')
    expect(limitNote(3, 5, 3)).toBeNull()
    expect(limitNote(4, 5, 3)?.key).toBe('ids.newFirmware')
    expect(limitNote(6, 5, 3)?.key).toBe('ids.tooMany')
  })
})
