// The RX groups and scan lists of the GD-88. Each kind has 250 places; a place without a name is free.
// Channels refer to a list by its place, from 1. A member is a contact's number, or a channel (channelRefs).

import { fail, message, ok, type Message, type Result } from '../../../codec/result'
import { byteAt, contactCount, numberBytes, patchImage, readNumber, RECORD_LENGTH, zoneChannels, type Gd88Image } from './image'
import { checkName, decodeName, encodeName, NAME_LENGTH } from './name'
import { LIST_COUNT, readChannels } from './channel'
import { readZones } from './zone'

export interface ListKind {
  offset: number
  length: number
  /** Where the members are in the record, the bytes of each, and how many fit. */
  members: number
  memberLength: number
  max: number
  /** Where a channel holds the place of its list. */
  inChannel: number
  origins: 'rxGroupOrigins' | 'scanListOrigins'
}
export const RX_GROUPS: ListKind = { offset: 0xe6bf, length: 210, members: 0x0a, memberLength: 2, max: 100, inChannel: 0x17, origins: 'rxGroupOrigins' }
export const SCAN_LISTS: ListKind = { offset: 0x13cf, length: 216, members: 0x10, memberLength: 4, max: 50, inChannel: 0x18, origins: 'scanListOrigins' }

/** Instead of a channel: the one the radio is on. */
export const CURRENT_CHANNEL = 0xffffffff

/** The number that lists and settings refer to a channel with: its zone's in the low 2 bytes, then its own. */
export const channelNumber = (image: Gd88Image, zone: number, index: number): number =>
  zone + 1 + readNumber(image.bytes, zoneChannels(image, zone).offset + index * RECORD_LENGTH, 2) * 0x10000

/** Every channel with its name and its zone's, by its number. */
export const channelRefs = (image: Gd88Image): Map<number, string> =>
  new Map(
    readZones(image).flatMap((zone) =>
      readChannels(image, zone.index).map((channel, i): [number, string] => [channelNumber(image, zone.index, i), `${zone.name} - ${channel.name}`]),
    ),
  )

/** Where a scan transmits (byte 0x0B, low bits): the channel it is on, the last one used, or a chosen one. */
export const SCAN_TX_MODES: ReadonlyMap<number, 'current' | 'last' | 'chosen'> = new Map([
  [0, 'current'],
  [4, 'last'],
  [8, 'chosen'],
])

export interface ScanOptions {
  talkBack: boolean
  txModeCode: number
  /** The chosen channel. */
  txChannel: number
}

export interface List {
  name: string
  members: number[]
  /** Only in scan lists. */
  scan?: ScanOptions
}

export const listOffset = (kind: ListKind, place: number): number => {
  if (!(place >= 1 && place <= LIST_COUNT)) {
    throw new RangeError(`no list ${place}`)
  }
  return kind.offset + (place - 1) * kind.length
}

export const readList = (image: Gd88Image, kind: ListKind, place: number): List => {
  const offset = listOffset(kind, place)
  const record = image.bytes.subarray(offset, offset + kind.length)
  return {
    name: decodeName(record.subarray(0, NAME_LENGTH)),
    members: Array.from({ length: kind.max }, (_, i) => readNumber(record, kind.members + i * kind.memberLength, kind.memberLength)).filter((n) => n !== 0),
    ...(kind === SCAN_LISTS && {
      scan: { talkBack: (byteAt(record, 0x0b) & 0x20) !== 0, txModeCode: byteAt(record, 0x0b) & 0x0f, txChannel: readNumber(record, 0x0c, 4) },
    }),
  }
}

/** The names of the lists, by their place. */
export const readListNames = (image: Gd88Image, kind: ListKind): Map<number, string> =>
  new Map(
    Array.from({ length: LIST_COUNT }, (_, i): [number, string] => {
      const offset = listOffset(kind, i + 1)
      return [i + 1, decodeName(image.bytes.subarray(offset, offset + NAME_LENGTH))]
    }).filter(([, name]) => name !== ''),
  )

const checkList = (image: Gd88Image, kind: ListKind, list: List, stored: List): Message | null => {
  const known = kind === SCAN_LISTS ? channelRefs(image) : null
  const count = contactCount(image)
  const exists = (member: number) => (known ? known.has(member) : member >= 1 && member <= count)
  return list.name === ''
    ? message('radioddity/gd88:error.noName')
    : (checkName(list.name, stored.name) ??
        (list.members.length > kind.max
          ? message('radioddity/gd88:error.members', { max: kind.max })
          : list.members.some((member) => !stored.members.includes(member) && !exists(member)) ||
              (list.scan && list.scan.txModeCode !== stored.scan?.txModeCode && !SCAN_TX_MODES.has(list.scan.txModeCode))
            ? message('error.option')
            : list.scan?.txModeCode === 8 && !exists(list.scan.txChannel)
              ? message('radioddity/gd88:error.noChannel')
              : null))
}

/** Changes a list, or makes one in a free place. Fails, changing nothing, when it is not valid. */
export const writeList = (image: Gd88Image, kind: ListKind, place: number, list: List): Result<Gd88Image> => {
  const stored = readList(image, kind, place)
  const wrong = checkList(image, kind, list, stored)
  if (wrong) {
    return fail(wrong)
  }
  const offset = listOffset(kind, place)
  const record = stored.name === '' ? new Uint8Array(kind.length) : image.bytes.slice(offset, offset + kind.length)
  if (list.name !== stored.name) {
    record.set(encodeName(list.name), 0)
  }
  if (stored.name === '' || list.members.join() !== stored.members.join()) {
    record.fill(0, kind.members, kind.members + kind.max * kind.memberLength)
    list.members.forEach((member, i) => record.set(numberBytes(member, kind.memberLength), kind.members + i * kind.memberLength))
  }
  if (list.scan) {
    record[0x0b] = (byteAt(record, 0x0b) & 0xd0) | (list.scan.talkBack ? 0x20 : 0) | list.scan.txModeCode
    record.set(numberBytes(list.scan.txChannel, 4), 0x0c)
  }
  return ok(patchImage(image, offset, record))
}

export const regionOf = (image: Gd88Image, kind: ListKind): Uint8Array => image.bytes.subarray(kind.offset, kind.offset + LIST_COUNT * kind.length)

export const listsChanged = (a: Gd88Image, b: Gd88Image, kind: ListKind): boolean => {
  const other = regionOf(b, kind)
  return regionOf(a, kind).some((byte, i) => byte !== other[i])
}
