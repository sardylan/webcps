import { describe, expect, it } from 'vitest'
import { LinkError, type Link } from '../../../serial/link'
import { CHANNEL_ITEMS, orderItems, removeItems, TALK_GROUP_ITEMS, ZONE_ITEMS } from '../codec/arrange'
import { readChannel, withTxColorCodes } from '../codec/channel'
import { AREAS, bytesAt, loadImage, patchImage, type D878Image } from '../codec/image'
import { writeMembers, ZONE_KIND } from '../codec/members'
import { IDENTITY, sampleBytes } from '../codec/sample.test-helper'
import { rename, ZONES } from '../codec/tables'
import { notWritable } from '../codec/used'
import { receiveImage } from './clone'
import { sendImage, SLOT_LENGTH, writeRequest } from './write'

const loaded = loadImage('radio.bin', sampleBytes())
if (!loaded.ok) throw new Error(loaded.error.key)
const sample = loaded.value
const must = <T>(r: { ok: true; value: T } | { ok: false }): T => {
  if (!r.ok) throw new Error('refused')
  return r.value
}
const slotOf = (address: number) => address - (address % SLOT_LENGTH)

interface Faults {
  identity?: Uint8Array
  /** The "W" that gets this answer, or none, in place of 0x06. */
  failAt?: { write: number; answer: number[] }
  /** The port closes at this "W". */
  closeAt?: number
  damaged?: boolean
  marks?: number[]
  silentEnd?: boolean
}

/** A radio with two copies of each slot: the first "W" erases the spare one, and only "END" makes it the valid one. */
const simulatedRadio = (faults: Faults = {}, held = sample) => {
  const slots = new Map<number, Uint8Array>()
  for (const [address, length] of AREAS) {
    const slot = slotOf(address)
    const memory = slots.get(slot) ?? new Uint8Array(SLOT_LENGTH).fill(0xff)
    memory.set(bytesAt(held, address, length), address - slot)
    memory.set(faults.marks ?? [0x22, 0x33, 0x44, 0x55, 0xff, 0xff, 0xff, 0xff, 0x55, 0x55, 0xaa, 0xaa], SLOT_LENGTH - 12)
    slots.set(slot, memory)
  }
  // Something that this page knows nothing of.
  slots.get(0x2500000)?.set([1, 2, 3], 0x9000)
  const spare = new Map<number, Uint8Array>()
  let output: number[] = []
  let session = false
  let closed = false
  const log = { writes: [] as number[], ends: 0, reads: 0 }
  const link: Link = {
    write: (bytes) => {
      const view = new DataView(bytes.buffer, bytes.byteOffset)
      const request = String.fromCharCode(...bytes)
      if (closed) return Promise.reject(new LinkError('closed'))
      if (request === 'PROGRAM') {
        session = true
        output.push(0x51, 0x58, 0x06)
      } else if (request === '\x02') output.push(...(faults.identity ?? IDENTITY))
      else if (request === 'END') {
        log.ends++
        session = false
        for (const [slot, memory] of spare) {
          memory.set([0x22, 0x33, 0x44, 0x55, 0xff, 0xff, 0xff, 0xff, 0x55, 0x55, 0xaa, 0xaa], SLOT_LENGTH - 12)
          slots.set(slot, memory)
        }
        spare.clear()
        if (!faults.silentEnd) output.push(0x06)
      } else if (session && bytes[0] === 0x52 && bytes.length === 6) {
        const address = view.getUint32(1)
        const from = slots.get(slotOf(address))
        const at = address - slotOf(address)
        const body = [...bytes.subarray(1), ...(from?.subarray(at, at + (bytes[5] ?? 0)) ?? [])]
        log.reads++
        output.push(0x57, ...body, (body.reduce((a, b) => a + b, 0) + (faults.damaged && log.reads > 60 ? 1 : 0)) & 0xff, 0x06)
      } else if (session && bytes[0] === 0x57 && bytes.length === 24 && bytes[5] === 16 && bytes[23] === 0x06) {
        const address = view.getUint32(1)
        const write = log.writes.push(address) - 1
        if (faults.closeAt === write) {
          closed = true
          return Promise.resolve()
        }
        if (faults.failAt?.write === write) {
          output.push(...faults.failAt.answer)
          return Promise.resolve()
        }
        if ((bytes.subarray(1, 22).reduce((a, b) => a + b, 0) & 0xff) !== bytes[22] || address % 16 !== 0) throw new Error('bad W')
        const memory = spare.get(slotOf(address)) ?? new Uint8Array(SLOT_LENGTH).fill(0xff)
        spare.set(slotOf(address), memory)
        // Memory of this kind only turns bits off until it is erased again.
        bytes.subarray(6, 22).forEach((byte, i) => (memory[address - slotOf(address) + i] = (memory[address - slotOf(address) + i] ?? 0) & byte))
        output.push(0x06)
      } else throw new Error(`unknown request ${request}`)
      return Promise.resolve()
    },
    read: (count) => {
      if (closed) return Promise.reject(new LinkError('closed'))
      if (output.length < count) return Promise.reject(new LinkError('timeout'))
      const out = Uint8Array.from(output.slice(0, count))
      output = output.slice(count)
      return Promise.resolve(out)
    },
  }
  const copy = () => new Map([...slots].map(([slot, memory]) => [slot, memory.slice()]))
  const turnOff = () => {
    spare.clear()
    closed = false
    session = false
  }
  return { link, log, copy, turnOff }
}
const slotIn = (memory: Map<number, Uint8Array>, slot: number): Uint8Array => memory.get(slot) ?? new Uint8Array()
const changed = (a: Map<number, Uint8Array>, b: Map<number, Uint8Array>) => [...a].filter(([slot, memory]) => Buffer.compare(memory, b.get(slot) ?? new Uint8Array()) !== 0).map(([slot]) => slot)
const send = (link: Link, image: D878Image) => sendImage(link, image, () => undefined)
const readBack = async (link: Link): Promise<D878Image> => must(loadImage('radio.bin', must(await receiveImage(link, () => undefined))))

describe('sendImage', () => {
  it('sends the frame of the protocol', () => {
    expect([...writeRequest(0x2500010, new Uint8Array(16).fill(1))]).toEqual([0x57, 2, 0x50, 0, 0x10, 16, ...new Array<number>(16).fill(1), 0x82, 0x06])
  })

  it('writes nothing when nothing is different', async () => {
    const radio = simulatedRadio()
    expect((await send(radio.link, sample)).ok).toBe(true)
    expect(radio.log.writes).toEqual([])
    expect(radio.log.ends).toBe(1)
  })

  it('writes only the slot that differs, whole, keeping what it does not know', async () => {
    const radio = simulatedRadio()
    const before = radio.copy()
    const progress: number[][] = []
    const next = patchImage(sample, [[0x2500000, [7]]])
    expect((await sendImage(radio.link, next, (...step) => progress.push(step))).ok).toBe(true)
    expect(new Set(radio.log.writes.map(slotOf))).toEqual(new Set([0x2500000]))
    // In order, each block once.
    expect(radio.log.writes).toEqual([...new Set(radio.log.writes)].sort((a, b) => a - b))
    const after = radio.copy()
    expect(changed(before, after)).toEqual([0x2500000])
    const differences = [...(after.get(0x2500000) ?? [])].flatMap((byte, i) => (byte === before.get(0x2500000)?.[i] ? [] : [i]))
    expect(differences).toEqual([0])
    expect([...slotIn(after, 0x2500000).subarray(0x9000, 0x9003)]).toEqual([1, 2, 3])
    expect(progress.at(-1)?.[0]).toBe(progress.at(-1)?.[1])
  })

  it('gives the channels of an older firmware the color codes for transmitting that the radio has', async () => {
    const radio = simulatedRadio({}, withTxColorCodes(sample))
    expect((await send(radio.link, must(rename(sample, ZONES, 0, 'Other')))).ok).toBe(true)
    const back = await readBack(radio.link)
    expect([0, 1].map((place) => readChannel(back, place).txColorCode)).toEqual([0, 1])
    expect(radio.log.writes.some((address) => slotOf(address) === 0x800000)).toBe(false)
  })

  it('gives back the same memory after moving and removing items', async () => {
    const edits: ((image: D878Image) => D878Image)[] = [
      (image) => orderItems(image, CHANNEL_ITEMS, [0, 1, 200], [200, 0, 1]),
      (image) => removeItems(image, TALK_GROUP_ITEMS, [0, 2]),
      (image) => removeItems(image, ZONE_ITEMS, [1]),
      (image) => must(rename(image, ZONES, 0, 'Other')),
    ]
    const next = edits.reduce((image, edit) => edit(image), sample)
    expect(notWritable(next)).toBeNull()
    const radio = simulatedRadio()
    expect((await send(radio.link, next)).ok).toBe(true)
    const back = await readBack(radio.link)
    expect(Buffer.compare(back.bytes, next.bytes)).toBe(0)
    // No old entry is left after the end of the table of the talk groups, and the removed records are blank.
    expect([...slotIn(radio.copy(), 0x4800000).subarray(8, 24)].every((byte) => byte === 0xff)).toBe(true)
    expect([...slotIn(radio.copy(), 0x2680000).subarray(208, 292)].every((byte) => byte === 0xff)).toBe(true)
    // Nothing is left to write.
    const writes = radio.log.writes.length
    expect((await send(radio.link, back)).ok).toBe(true)
    expect(radio.log.writes).toHaveLength(writes)
  })

  it.each([
    ['is not acknowledged', { failAt: { write: 300, answer: [] } }],
    ['is refused', { failAt: { write: 0, answer: [0x15] } }],
    ['is cut by the port', { closeAt: 200 }],
  ] as const)('sends nothing more, not even the END, when a writing %s, and the old memory stays', async (_, faults) => {
    const radio = simulatedRadio(faults as unknown as Faults)
    const before = radio.copy()
    const result = await send(radio.link, orderItems(sample, CHANNEL_ITEMS, [0, 1, 200], [200, 0, 1]))
    expect(result).toMatchObject({ ok: false, error: { key: 'anytone/d878uvii:guide.writeStopped' } })
    expect(radio.log.ends).toBe(0)
    expect(radio.log.writes).toHaveLength(('failAt' in faults ? faults.failAt.write : faults.closeAt) + 1)
    radio.turnOff()
    expect(changed(before, radio.copy())).toEqual([])
  })

  it.each([
    ['another radio', { identity: Uint8Array.of(...IDENTITY.slice(0, 12), 0x32, ...IDENTITY.slice(13)) }, 'error.otherRadio'],
    ['a damaged reading', { damaged: true }, 'error.checksumBeforeWriting'],
    ['a memory without the marks of the slots', { marks: new Array<number>(12).fill(0xff) }, 'error.unknownMemory'],
    ['a copy that was replaced', { marks: [0x22, 0x33, 0x44, 0x55, 0xaa, 0xaa, 0x55, 0x55, 0x55, 0x55, 0xaa, 0xaa] }, 'error.unknownMemory'],
  ])('writes nothing to %s, and closes the session', async (_, faults, key) => {
    const radio = simulatedRadio(faults)
    expect(await send(radio.link, patchImage(sample, [[0x2500000, [7]]]))).toMatchObject({ ok: false, error: { key: `anytone/d878uvii:${key}` } })
    expect(radio.log.writes).toEqual([])
    expect(radio.log.ends).toBe(1)
  })

  it('says when the radio does not confirm the end', async () => {
    const radio = simulatedRadio({ silentEnd: true })
    expect(await send(radio.link, patchImage(sample, [[0x2500000, [7]]]))).toMatchObject({ error: { key: 'anytone/d878uvii:error.notConfirmed' } })
    expect(radio.log.ends).toBe(1)
  })
})

describe('notWritable', () => {
  it('refuses what a radio may not take', () => {
    expect(notWritable(sample)).toBeNull()
    expect(notWritable(patchImage(sample, [[0xfc0840, new Uint8Array(64).fill(0xff)]]))).toMatchObject({ key: 'anytone/d878uvii:blocked.noVfo' })
    expect(notWritable(removeItems(sample, CHANNEL_ITEMS, [0, 1, 200]))).toMatchObject({ key: 'anytone/d878uvii:blocked.none' })
    expect(notWritable(writeMembers(sample, ZONE_KIND, 1, []))).toMatchObject({ key: 'anytone/d878uvii:blocked.emptyZone', values: { zone: 'Away' } })
  })
})

it('every area is in a first copy, and in one slot', () => {
  for (const [address, length] of AREAS) {
    expect(slotOf(address) % (2 * SLOT_LENGTH)).toBe(0)
    expect(slotOf(address + length - 1)).toBe(slotOf(address))
  }
})
