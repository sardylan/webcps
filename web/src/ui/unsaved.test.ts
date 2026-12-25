import { beforeAll, describe, expect, it } from 'vitest'
import { startLanguage } from '../i18n'
import { changesText, sameMemory } from './unsaved'

const image = (...bytes: number[]) => ({ fileName: 'x.img', bytes: Uint8Array.from(bytes) })

describe('sameMemory', () => {
  it('compares the bytes, not the objects', () => {
    expect(sameMemory(image(1, 2), image(1, 2))).toBe(true)
    expect(sameMemory(image(1, 2), image(1, 3))).toBe(false)
    expect(sameMemory(image(1, 2), image(1, 2, 3))).toBe(false)
  })
})

describe('changesText', () => {
  beforeAll(() => startLanguage('en'))

  it('names only what changed', () => {
    expect(changesText(1, false)).toBe('1 changed channel')
    expect(changesText(2, true)).toBe('2 changed channels and changed settings')
    expect(changesText(0, true)).toBe('changed settings')
  })
})
