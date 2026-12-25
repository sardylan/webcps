import { describe, expect, it } from 'vitest'
import { distinctBlocks, memoryBackup } from '../codec/sample.test-helper'
import {
  ACK,
  ADJUST_OFFSET,
  CHUNK_SIZE,
  chunkOffsets,
  FRAME_COUNT,
  FRAME_SIZE,
  imageFrames,
  LinkError,
  makeFrame,
  receiveImage,
  sendImage,
  TRANSFER_SIZE,
  type Link,
} from './clone'

const backup = distinctBlocks()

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
    if (!r.ok) throw new Error(r.error.key)
    expect(acks).toEqual(new Array(FRAME_COUNT).fill(ACK))
    expect(progress.at(-1)).toBe(TRANSFER_SIZE)

    // Everything but the adjustment block, which the radio does not send, matches the backup,
    // header checksum included.
    const differing = [...r.value.keys()].filter((i) => r.value[i] !== backup[i])
    expect(differing.every((i) => i >= ADJUST_OFFSET && i < ADJUST_OFFSET + CHUNK_SIZE)).toBe(true)
    expect([...r.value.subarray(ADJUST_OFFSET, ADJUST_OFFSET + CHUNK_SIZE)]).toEqual(new Array(CHUNK_SIZE).fill(0xff))
  })

  it("ignores the payload of the end frame: a radio repeats the previous one there", async () => {
    const frames = radioFrames(backup)
    const previous = frames.at(-2) ?? new Uint8Array(0)
    frames[frames.length - 1] = makeFrame(0xff, 0xfe, previous.subarray(2, 130))
    const r = await receiveImage(simulatedRadio(frames).link, () => {})
    expect(r.ok && [...r.value.subarray(128, 256)]).toEqual([...backup.subarray(128, 256)])
  })

  it('reports a damaged frame', async () => {
    const frames = radioFrames(backup)
    const damaged = frames[5]?.slice()
    if (!damaged) throw new Error('no frame')
    damaged[40] = (damaged[40] ?? 0) ^ 0x01
    frames[5] = damaged
    const r = await receiveImage(simulatedRadio(frames).link, () => {})
    expect(r).toEqual({ ok: false, error: { key: 'yaesu/ftm100d:error.damaged', values: { block: 6, total: 600 } } })
  })

  it('reports a radio that never starts, or stops in the middle', async () => {
    const silent = await receiveImage(simulatedRadio(radioFrames(backup), 0).link, () => {})
    expect(silent).toEqual({ ok: false, error: { key: 'error.nothingArrived', values: { seconds: 60 } } })
    const stopped = await receiveImage(simulatedRadio(radioFrames(backup), 100).link, () => {})
    expect(stopped).toEqual({ ok: false, error: { key: 'yaesu/ftm100d:error.stopped', values: { block: 101, total: 600 } } })
  })

  it('refuses a radio that is not an FTM-100D', async () => {
    const other = backup.slice()
    other[3] = 0x39
    const r = await receiveImage(simulatedRadio(radioFrames(other)).link, () => {})
    expect(r).toEqual({ ok: false, error: { key: 'yaesu/ftm100d:error.notRadio' } })
  })
})

describe('imageFrames', () => {
  const frames = imageFrames(backup)
  const headers = frames.map((f) => [f[0], f[1]])

  it('starts with the identification and ends with an empty frame', () => {
    expect(frames).toHaveLength(FRAME_COUNT)
    // "AH048$", 1, 0, then the version of the sample; zeros up to the sum.
    const id = [0, 0, 0x41, 0x48, 0x30, 0x34, 0x38, 0x24, 1, 0, 2, 3, 4]
    expect([...(frames[0] ?? [])]).toEqual([...id, ...new Array(117).fill(0), 0x53])
    expect([...(frames.at(-1) ?? [])]).toEqual([0xff, 0xfe, ...new Array(128).fill(0), 0xfd])
  })

  it('names each chunk by its offset, as 16 bits, and the one at 128 by FF FD', () => {
    expect(headers.slice(1, 3)).toEqual([[0x01, 0x00], [0x01, 0x80]])
    // 1024 is skipped: 896 is followed by 1152.
    expect(headers.slice(6, 8)).toEqual([[0x03, 0x80], [0x04, 0x80]])
    // 65,536 is written 00 00; the last chunk is at 76,672 (0x12B80).
    expect(headers[510]).toEqual([0x00, 0x00])
    expect(headers.at(-3)).toEqual([0x2b, 0x80])
    expect(headers.at(-2)).toEqual([0xff, 0xfd])
  })

  it('carries the bytes of each chunk and the sum of the frame', () => {
    chunkOffsets().forEach((offset, i) => {
      const frame = frames[i + 1] ?? new Uint8Array(0)
      expect([...frame.subarray(2, 130)]).toEqual([...backup.subarray(offset, offset + CHUNK_SIZE)])
      expect(frame[130]).toBe(frame.subarray(0, 130).reduce((s, b) => s + b, 0) % 256)
    })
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
    const image = distinctBlocks()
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
    const image = distinctBlocks()
    const silent = await sendImage(receivingRadio(() => null).link, image, () => {})
    expect(silent).toEqual({ ok: false, error: { key: 'yaesu/ftm100d:error.noAnswer' } })
    const refused = await sendImage(receivingRadio((n) => (n === 3 ? 0x15 : ACK)).link, image, () => {})
    expect(refused).toEqual({ ok: false, error: { key: 'yaesu/ftm100d:error.refused', values: { block: 3, total: 600, answer: '0x15' } } })
    const stopped = await sendImage(receivingRadio((n) => (n > 50 ? null : ACK)).link, image, () => {})
    expect(stopped).toEqual({ ok: false, error: { key: 'yaesu/ftm100d:error.stoppedAnswering', values: { block: 51, total: 600 } } })
  })

  it('refuses an image that is not a full one', async () => {
    const r = await sendImage(receivingRadio(() => ACK).link, memoryBackup(), () => {})
    expect(r).toEqual({ ok: false, error: { key: 'yaesu/ftm100d:error.fullImage' } })
  })
})
