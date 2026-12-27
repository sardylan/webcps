import { describe, expect, it } from 'vitest'
import { arrangeZones } from '../codec/arrange'
import { sampleBytes } from '../codec/sample.test-helper'
import { gd88 } from './model'

describe('the GD-88 in the editor', () => {
  const loaded = gd88.load('radio.bin', sampleBytes())
  if (!loaded.ok) throw new Error(loaded.error.key)
  const image = loaded.value

  it('lists the channels of the zones', () => {
    expect(gd88.channels(image).map((c) => [gd88.slotLabel(c.slot), c.name, c.shift, c.squelch, c.mode])).toEqual([
      ['1-1', 'Analog', '− 0.600', '88.5 Hz', 'NFM'],
      ['1-2', 'Digital', '+ 5.000', 'CC1 TS2 Local', 'DMR'],
      ['2-1', 'Full name!', '', 'CC1 N0CALL', 'DMR'],
    ])
  })

  it('has five tabs, and only the one of a change is changed', () => {
    expect(gd88.tabs(image)).toEqual([])
    const changedTabs = (next: typeof image) => gd88.panels.filter((p) => p.changed(image, next)).map((p) => p.id)
    expect(gd88.panels.map((p) => p.id)).toEqual(['radio-info', 'settings', 'contacts', 'lists', 'zones'])
    expect(changedTabs(image)).toEqual([])
    const moved = arrangeZones(image, [1, 0])
    expect(changedTabs(moved)).toEqual(['zones'])
    expect(gd88.panels.at(-1)?.restore(moved, image).bytes).toEqual(image.bytes)
  })

  it('writes no image longer than the radio takes', () => {
    expect(gd88.cable.writeBlocked(image)).toBeNull()
    expect(gd88.cable.writeBlocked({ ...image, bytes: new Uint8Array(256 * 2048) })).not.toBeNull()
  })
})
