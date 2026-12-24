import { describe, expect, it } from 'vitest'
import { fixture } from '../../codec/fixtures.test-helper'
import {
  ACK,
  ADJUST_OFFSET,
  CHUNK_SIZE,
  chunkOffsets,
  FRAME_COUNT,
  FRAME_SIZE,
  imageFrames,
  LinkError,
  receiveImage,
  sendImage,
  TRANSFER_SIZE,
  type Link,
} from './clone'

const backup = fixture('CLNFTM100D.dat')

/** The frames a radio holding `image` sends, in order: the same as the PC sends. */
const radioFrames = imageFrames

/** A radio that sends the next frame only after the ACK of the previous one. */
const simulatedRadio = (frames: Uint8Array[], stopAfter = frames.length) => {
  let next = 0
  let waitingAck = false
  const acks: number[] = []
  const link: Link = {
    read: async (count) => {
      expect(count).toBe(FRAME_SIZE)
      const frame = frames[next]
      if (waitingAck || frame === undefined || next >= stopAfter) {
        throw new LinkError('timeout')
      }
      next += 1
      waitingAck = true
      return frame
    },
    write: async (bytes) => {
      acks.push(...bytes)
      waitingAck = false
    },
  }
  return { link, acks }
}

describe('chunkOffsets', () => {
  it('lists every chunk from 256, without the adjustment block, then 128', () => {
    const offsets = chunkOffsets()
    expect(offsets[0]).toBe(256)
    expect(offsets).not.toContain(ADJUST_OFFSET)
    expect(offsets.at(-2)).toBe(76_672)
    expect(offsets.at(-1)).toBe(128)
    expect(FRAME_COUNT).toBe(600)
  })
})

describe('receiveImage', () => {
  it('rebuilds the image the radio holds, acknowledging every frame', async () => {
    const { link, acks } = simulatedRadio(radioFrames(backup))
    const progress: number[] = []
    const r = await receiveImage(link, (received, total) => {
      expect(total).toBe(TRANSFER_SIZE)
      progress.push(received)
    })
    if (!r.ok) throw new Error(r.error)
    expect(acks).toEqual(new Array(FRAME_COUNT).fill(ACK))
    expect(progress.at(-1)).toBe(TRANSFER_SIZE)

    // Everything but the adjustment block, which the radio does not send, matches the backup,
    // header checksum included.
    const differing = [...r.value.keys()].filter((i) => r.value[i] !== backup[i])
    expect(differing.every((i) => i >= ADJUST_OFFSET && i < ADJUST_OFFSET + CHUNK_SIZE)).toBe(true)
    expect([...r.value.subarray(ADJUST_OFFSET, ADJUST_OFFSET + CHUNK_SIZE)]).toEqual(new Array(CHUNK_SIZE).fill(0xff))
  })

  it('reports a damaged frame', async () => {
    const frames = radioFrames(backup)
    const damaged = frames[5]?.slice()
    if (!damaged) throw new Error('no frame')
    damaged[40] = (damaged[40] ?? 0) ^ 0x01
    frames[5] = damaged
    const r = await receiveImage(simulatedRadio(frames).link, () => {})
    expect(r).toEqual({ ok: false, error: expect.stringContaining('checksum, block 6 of 600') })
  })

  it('reports a radio that never starts, or stops in the middle', async () => {
    const silent = await receiveImage(simulatedRadio(radioFrames(backup), 0).link, () => {})
    expect(silent).toEqual({ ok: false, error: expect.stringContaining('Nothing arrived from the radio') })
    const stopped = await receiveImage(simulatedRadio(radioFrames(backup), 100).link, () => {})
    expect(stopped).toEqual({ ok: false, error: expect.stringContaining('block 101 of 600') })
  })

  it('refuses a radio that is not an FTM-100D', async () => {
    const other = backup.slice()
    other[3] = 0x39
    const r = await receiveImage(simulatedRadio(radioFrames(other)).link, () => {})
    expect(r).toEqual({ ok: false, error: expect.stringContaining('not as an FTM-100D') })
  })
})

describe('imageFrames', () => {
  it('builds the frames a real FTM-100D sent (capture of doc/analysis/FTM100D/read_radio.py)', () => {
    const capture = fixture('radio-raw.bin')
    const frames = imageFrames(fixture('radio-read.dat'))
    const sent = (i: number) => capture.subarray(i * FRAME_SIZE, (i + 1) * FRAME_SIZE)
    expect(capture.length).toBe(FRAME_COUNT * FRAME_SIZE)
    frames.slice(0, -1).forEach((frame, i) => expect([...frame]).toEqual([...sent(i)]))
    // The radio's end frame repeats the payload of the frame before it (a reused buffer);
    // the page sends zeros, which the radio accepts. Only its header must match.
    const end = sent(FRAME_COUNT - 1)
    expect([...end.subarray(0, 2)]).toEqual([0xff, 0xfe])
    expect([...end.subarray(2, 130)]).toEqual([...sent(FRAME_COUNT - 2).subarray(2, 130)])
  })
})

/** A radio in "Other → This radio": rebuilds the image and answers each whole frame. */
const receivingRadio = (answer: (frame: number) => number | null) => {
  const received: Uint8Array[] = []
  let pending = new Uint8Array(0)
  const link: Link = {
    write: async (bytes) => {
      const all = new Uint8Array(pending.length + bytes.length)
      all.set(pending)
      all.set(bytes, pending.length)
      pending = all
      while (pending.length >= FRAME_SIZE) {
        received.push(pending.slice(0, FRAME_SIZE))
        pending = pending.slice(FRAME_SIZE)
      }
    },
    read: async (count) => {
      expect(count).toBe(1)
      const reply = answer(received.length)
      if (reply === null) {
        throw new LinkError('timeout')
      }
      return Uint8Array.of(reply)
    },
  }
  return { link, received }
}

describe('sendImage', () => {
  // 600 frames with the 10 ms gap: about 6 s.
  it('sends every frame and waits for each ACK', { timeout: 15_000 }, async () => {
    const image = fixture('radio-read.dat')
    const { link, received } = receivingRadio(() => ACK)
    const progress: number[] = []
    const r = await sendImage(link, image, (sent) => progress.push(sent))
    expect(r.ok).toBe(true)
    expect(received.map((f) => [...f])).toEqual(imageFrames(image).map((f) => [...f]))
    expect(progress.at(-1)).toBe(TRANSFER_SIZE)
  })

  it('never sends the adjustment block or the header after the identification', () => {
    const image = backup.slice()
    image.fill(0x5a, ADJUST_OFFSET, ADJUST_OFFSET + CHUNK_SIZE)
    image.fill(0x5a, 11, 127)
    const frames = imageFrames(image)
    expect(frames.every((f) => !f.subarray(2, 130).every((b) => b === 0x5a))).toBe(true)
    expect([...(frames[0] ?? new Uint8Array(0)).subarray(13, 130)]).toEqual(new Array(117).fill(0))
  })

  it('reports a radio that is not waiting, refuses or stops', { timeout: 15_000 }, async () => {
    const image = fixture('radio-read.dat')
    const silent = await sendImage(receivingRadio(() => null).link, image, () => {})
    expect(silent).toEqual({ ok: false, error: expect.stringContaining('did not answer') })
    const refused = await sendImage(receivingRadio((n) => (n === 3 ? 0x15 : ACK)).link, image, () => {})
    expect(refused).toEqual({ ok: false, error: expect.stringContaining('refused block 3 of 600 (answer 0x15)') })
    const stopped = await sendImage(receivingRadio((n) => (n > 50 ? null : ACK)).link, image, () => {})
    expect(stopped).toEqual({ ok: false, error: expect.stringContaining('stopped answering (block 51 of 600)') })
  })

  it('refuses an image that is not a full one', async () => {
    const r = await sendImage(receivingRadio(() => ACK).link, fixture('MEMFTM100D.dat'), () => {})
    expect(r).toEqual({ ok: false, error: expect.stringContaining('Only a full FTM-100D image') })
  })
})
