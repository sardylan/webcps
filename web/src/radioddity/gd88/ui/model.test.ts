import { describe, expect, it } from 'vitest'
import { sampleBytes } from '../codec/sample.test-helper'
import { gd88 } from './model'

describe('the GD-88 in the editor', () => {
  const loaded = gd88.load('radio.bin', sampleBytes())
  if (!loaded.ok) throw new Error(loaded.error.key)
  const image = loaded.value

  it('has a tab per zone, with its channels', () => {
    expect(gd88.tabs(image)).toEqual([{ id: 'zone-1', label: 'Home' }, { id: 'zone-2', label: 'Away' }])
    expect(gd88.channels(image).map((c) => [gd88.tabOf(c.slot), gd88.slotLabel(c.slot), c.name, c.shift, c.squelch, c.mode])).toEqual([
      ['zone-1', '1-1', 'Analog', '− 0.600', '88.5 Hz', 'NFM'],
      ['zone-1', '1-2', 'Digital', '+ 5.000', 'CC1 TS2 Local', 'DMR'],
      ['zone-2', '2-1', 'Full name!', '', 'CC1 N0CALL', 'DMR'],
    ])
  })

  it('cannot write to the radio', () => {
    expect(gd88.cable.write).toBeUndefined()
  })
})
