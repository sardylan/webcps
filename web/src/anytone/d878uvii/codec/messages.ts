// The quick messages: 100 texts at fixed places, a byte for each telling whether it is in use, and a chain that
// gives their order. Hot keys refer to a message by its place.

import { decodeText, printable } from '../../../codec/settings'
import { fail, message, ok, type Result } from '../../../codec/result'
import { byteAt, bytesAt, inBanks, patchImage, type Area, type D878Image } from './image'

export const MESSAGES_ID = 'messages'
export const MESSAGE_COUNT = 100
/** The most characters that every known description of this memory agrees on. */
export const MESSAGE_LENGTH = 99
/** The text and the 0 that ends it; the rest of its 256 bytes is kept. */
const FIELD = MESSAGE_LENGTH + 1
const STEP = 0x100
const IN_USE: Area = [0x1640800, 0x90]
const ORDER: Area = [0x1640000, MESSAGE_COUNT * 16]
const END = 0xff

export const messageAt = inBanks(0x2140000, 8, STEP)
export const MESSAGE_AREAS: readonly Area[] = [IN_USE, ORDER, ...Array.from({ length: 13 }, (_, bank): Area => [messageAt(bank * 8), 8 * STEP])]

/** The places in use, in order. */
export const usedMessages = (image: D878Image): number[] => {
  const map = bytesAt(image, ...IN_USE)
  return Array.from({ length: MESSAGE_COUNT }, (_, place) => place).filter((place) => byteAt(map, place) === 0)
}

export const readMessage = (image: D878Image, place: number): string => decodeText(bytesAt(image, messageAt(place), FIELD))

/** Makes the chain again: one item for each message, naming itself and the next one. */
export const listMessages = (image: D878Image): D878Image => {
  const used = usedMessages(image)
  const order = new Uint8Array(ORDER[1]).fill(0xff)
  used.forEach((place, i) => order.set([0, 0, used[i + 1] ?? END, place, ...new Uint8Array(12)], i * 16))
  return patchImage(image, [[ORDER[0], order]])
}

const store = (image: D878Image, place: number, text: string): D878Image =>
  patchImage(image, [[messageAt(place), Uint8Array.from({ length: FIELD }, (_, i) => (i < text.length ? text.charCodeAt(i) : 0))]])

/** Changes the text of a message in use; the stored one is accepted as it is. */
export const writeMessage = (image: D878Image, place: number, text: string): Result<D878Image> =>
  text === readMessage(image, place)
    ? ok(image)
    : text === ''
      ? fail('anytone/d878uvii:error.noText')
      : text.length > MESSAGE_LENGTH
        ? fail(message('error.nameLength', { max: MESSAGE_LENGTH }))
        : [...text].every((c) => printable(c) === c)
          ? ok(store(image, place, text))
          : fail('error.nameCharacter')

export const addMessage = (image: D878Image, place: number, text: string): D878Image =>
  listMessages(patchImage(store(image, place, text), [[IN_USE[0] + place, [0]]]))

/** Everything of a message: its text, and the byte that tells whether it is in use. */
export const messageParts = (place: number): Area[] => [[messageAt(place), STEP], [IN_USE[0] + place, 1]]
