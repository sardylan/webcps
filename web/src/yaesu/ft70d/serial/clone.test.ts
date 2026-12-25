import { describe, expect, it } from 'vitest'
import { BUFFER_SIZE, ID_LENGTH, transferChecksum } from '../codec/image'
import { SAMPLE_ID, sampleBuffer } from '../codec/sample.test-helper'
import { LinkError, type Link } from '../../../serial/link'
import { ACK, receiveImage, sendImage, TRANSFER_SIZE } from './clone'

/** A radio that sends its memory once the link is read, as the FT-70D does when started. */
const sendingRadio = (stream: Uint8Array, expectAck = true): Link & { written: number[] } => {
  let position = 0
  const written: number[] = []
  let acked = false
  return {
    written,
    read: (count) => {
      // The buffer is sent only after the PC has answered the identification.
      if (position >= ID_LENGTH && expectAck && !acked) {
        return Promise.reject(new LinkError('timeout'))
      }
      if (position + count > stream.length) {
        return Promise.reject(new LinkError('timeout'))
      }
      const out = stream.slice(position, position + count)
      position += count
      return Promise.resolve(out)
    },
    write: (bytes) => {
      written.push(...bytes)
      acked ||= bytes[0] === ACK
      return Promise.resolve()
    },
  }
}

const radioStream = (buffer = sampleBuffer(), check = transferChecksum(SAMPLE_ID, buffer)) =>
  new Uint8Array([...SAMPLE_ID, ...buffer, check])

describe('receiveImage', () => {
  it('reads the identification, answers it, and reads the buffer and its check byte', async () => {
    const radio = sendingRadio(radioStream())
    const progress: number[] = []
    const r = await receiveImage(radio, (done) => progress.push(done))
    expect(r.ok && r.value).toEqual(new Uint8Array([...SAMPLE_ID, ...sampleBuffer()]))
    expect(radio.written).toEqual([ACK])
    expect(progress.at(-1)).toBe(TRANSFER_SIZE)
  })

  it('skips stray bytes before the identification', async () => {
    for (const stray of [[ACK], [0x00], [0xff, 0x41, 0x48]]) {
      const r = await receiveImage(sendingRadio(new Uint8Array([...stray, ...radioStream()]), false), () => undefined)
      expect(r.ok && r.value).toEqual(new Uint8Array([...SAMPLE_ID, ...sampleBuffer()]))
    }
    const noise = await receiveImage(sendingRadio(new Uint8Array(100), false), () => undefined)
    expect(noise).toEqual({ ok: false, error: expect.objectContaining({ key: 'yaesu/ft70d:error.notRadio' }) })
  })

  it('reports a damaged transfer, another radio and a radio that stops', async () => {
    const bad = await receiveImage(sendingRadio(radioStream(sampleBuffer(), 0)), () => undefined)
    expect(bad).toEqual({ ok: false, error: expect.objectContaining({ key: 'yaesu/ft70d:error.checksum' }) })
    const other = new Uint8Array([...radioStream()])
    other[0] = 0x42
    expect(await receiveImage(sendingRadio(other), () => undefined)).toEqual({ ok: false, error: expect.objectContaining({ key: 'yaesu/ft70d:error.notRadio' }) })
    const short = await receiveImage(sendingRadio(radioStream().slice(0, 5000)), () => undefined)
    expect(short).toEqual({ ok: false, error: expect.objectContaining({ key: 'yaesu/ft70d:error.stopped' }) })
  })
})

/** A radio waiting to receive: answers the identification and records the rest. */
const receivingRadio = (answer: number[] = [ACK]): Link & { received: number[] } => {
  const received: number[] = []
  const replies = [...answer]
  return {
    received,
    read: (count) => (replies.length >= count ? Promise.resolve(Uint8Array.from(replies.splice(0, count))) : Promise.reject(new LinkError('timeout'))),
    write: (bytes) => {
      received.push(...bytes)
      return Promise.resolve()
    },
  }
}

const fast = { afterAckMs: 0, gapMs: 0, afterEndMs: 0 }

describe('sendImage', () => {
  it('sends the identification, waits for the ACK, then the buffer and the check byte', async () => {
    const radio = receivingRadio()
    const buffer = sampleBuffer()
    const r = await sendImage(radio, SAMPLE_ID, buffer, () => undefined, fast)
    expect(r.ok).toBe(true)
    expect(radio.received).toEqual([...SAMPLE_ID, ...buffer, transferChecksum(SAMPLE_ID, buffer)])
    expect(radio.received).toHaveLength(ID_LENGTH + BUFFER_SIZE + 1)
  })

  it('works through a cable that echoes', async () => {
    const r = await sendImage(receivingRadio([...SAMPLE_ID, ACK]), SAMPLE_ID, sampleBuffer(), () => undefined, fast)
    expect(r.ok).toBe(true)
  })

  it('stops when the radio does not answer or refuses', async () => {
    expect(await sendImage(receivingRadio([]), SAMPLE_ID, sampleBuffer(), () => undefined, fast)).toEqual({ ok: false, error: expect.objectContaining({ key: 'yaesu/ft70d:error.noAnswer' }) })
    expect(await sendImage(receivingRadio([0x15]), SAMPLE_ID, sampleBuffer(), () => undefined, fast)).toEqual({ ok: false, error: expect.objectContaining({ key: 'yaesu/ft70d:error.refused' }) })
    expect((await sendImage(receivingRadio(), new Uint8Array(10), sampleBuffer(), () => undefined, fast)).ok).toBe(false)
  })
})
