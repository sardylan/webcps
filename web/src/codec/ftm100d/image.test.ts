import { describe, expect, it } from 'vitest'
import { fixture } from '../fixtures.test-helper'
import { loadImage, patchImage } from './image'

describe('loadImage', () => {
  it('loads full and memory backups', () => {
    const full = loadImage('CLNFTM100D.dat', fixture('CLNFTM100D.dat'))
    expect(full.ok && full.value.layout.kind).toBe('full')
    const memory = loadImage('MEMFTM100D.dat', fixture('MEMFTM100D.dat'))
    expect(memory.ok && memory.value.layout.kind).toBe('memory')
  })

  it('refuses a setup backup', () => {
    const r = loadImage('SYSFTM100D.dat', fixture('SYSFTM100D.dat'))
    expect(!r.ok && r.error).toContain('SETUP')
  })

  it('refuses other sizes and a wrong model code', () => {
    expect(loadImage('x', new Uint8Array(10)).ok).toBe(false)
    expect(loadImage('x', new Uint8Array(76_800)).ok).toBe(false)
  })

  it('copies the bytes it is given', () => {
    const bytes = fixture('CLNFTM100D.dat')
    const r = loadImage('a', bytes)
    bytes[0] = 0
    expect(r.ok && r.value.bytes[0]).toBe(0x41)
  })
})

describe('patchImage', () => {
  it('returns a new image and leaves the old one unchanged', () => {
    const r = loadImage('a', fixture('CLNFTM100D.dat'))
    if (!r.ok) throw new Error(r.error)
    const patched = patchImage(r.value, [{ offset: 0x10, bytes: Uint8Array.of(1, 2) }])
    expect([...patched.bytes.subarray(0x10, 0x12)]).toEqual([1, 2])
    expect([...r.value.bytes.subarray(0x10, 0x12)]).toEqual([0, 0])
  })
})
