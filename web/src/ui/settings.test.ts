import { describe, expect, it } from 'vitest'
import { DEFAULT_SETTINGS, parseSettings } from './settings'

describe('parseSettings', () => {
  it('uses the defaults when nothing is stored or the text is not JSON', () => {
    expect(parseSettings(null)).toEqual(DEFAULT_SETTINGS)
    expect(parseSettings('{oops')).toEqual(DEFAULT_SETTINGS)
    expect(parseSettings('42')).toEqual(DEFAULT_SETTINGS)
  })

  it('reads valid values', () => {
    expect(parseSettings('{"tab":"B","show":"enabled","search":"RPT","device":"ftm100d"}')).toEqual({
      tab: 'B',
      show: 'enabled',
      search: 'RPT',
      device: 'ftm100d',
    })
  })

  it('replaces each invalid value with its default', () => {
    expect(parseSettings('{"tab":"no tab!","show":"x","search":3,"device":"ft-1"}')).toEqual(DEFAULT_SETTINGS)
  })
})
