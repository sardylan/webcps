// Adds, removes and moves the zones and channels of the GD-88. They are packed one after the other and
// numbered from 1 by their place, so each change writes them all again, and with them what refers to a
// channel by its number: the scan lists, the GPS and the digital APRS.

import { LIST_COUNT, readChannels } from './channel'
import { byteAt, CHANNEL_COUNT, numberBytes, originOf, PAGE_SIZE, readNumber, RECORD_LENGTH, ZONE_COUNT, zoneChannels, zoneCount, zonesOffset, type Gd88Image } from './image'
import { renumberContacts } from './contactOrder'
import { channelNumber, CURRENT_CHANNEL, SCAN_LISTS } from './lists'
import { encodeName } from './name'
import { DIGITAL_APRS, GPS_CHANNEL } from './settings'
import { readZones } from './zone'

/** What the radio holds. A zone has at least one channel. */
export const MAX_CHANNELS = 4_000
/** In the radio's specifications; its later firmware makes room as needed, so more may work. */
export const USUAL_ZONES = 16
export const USUAL_ZONE_CHANNELS = 250

interface Entry {
  record: Uint8Array
  /** The number that lists and settings refer to it with now, or null for a new channel. */
  number: number | null
  /** Its place in the loaded image, as in `Gd88Image.origins`. */
  origin: number | null
}
interface Block {
  record: Uint8Array
  channels: Entry[]
}

const blocksOf = (image: Gd88Image): Block[] =>
  Array.from({ length: zoneCount(image) }, (_, zone) => {
    const start = zonesOffset(image) + zone * RECORD_LENGTH
    const { offset, count } = zoneChannels(image, zone)
    return {
      record: image.bytes.slice(start, start + RECORD_LENGTH),
      channels: Array.from({ length: count }, (__, index) => ({
        record: image.bytes.slice(offset + index * RECORD_LENGTH, offset + (index + 1) * RECORD_LENGTH),
        number: channelNumber(image, zone, index),
        origin: originOf(image, zone, index),
      })),
    }
  })

/** Changes the channels that lists and settings refer to; one without a new number was removed. */
const renumber = (bytes: Uint8Array, numbers: ReadonlyMap<number, number>): void => {
  for (let place = 0; place < LIST_COUNT; place++) {
    const list = bytes.subarray(SCAN_LISTS.offset + place * SCAN_LISTS.length, SCAN_LISTS.offset + (place + 1) * SCAN_LISTS.length)
    if (byteAt(list, 0) !== 0) {
      const members = Array.from({ length: SCAN_LISTS.max }, (_, i) => readNumber(list, SCAN_LISTS.members + i * 4, 4))
        .map((member) => numbers.get(member) ?? 0)
        .filter((member) => member !== 0)
      list.fill(0, SCAN_LISTS.members, SCAN_LISTS.members + SCAN_LISTS.max * 4)
      members.forEach((member, i) => list.set(numberBytes(member, 4), SCAN_LISTS.members + i * 4))
      const chosen = readNumber(list, 0x0c, 4)
      if (chosen !== 0 && !numbers.has(chosen) && (byteAt(list, 0x0b) & 0x0f) === 8) {
        // Its channel is gone: it transmits on the current one.
        list[0x0b] = byteAt(list, 0x0b) & 0xf0
      }
      list.set(numberBytes(numbers.get(chosen) ?? 0, 4), 0x0c)
    }
  }
  const settings = [{ offset: GPS_CHANNEL, removed: 0 }, ...DIGITAL_APRS.map(({ offset }) => ({ offset, removed: CURRENT_CHANNEL }))]
  for (const { offset, removed } of settings) {
    const number = readNumber(bytes, offset, 4)
    if (number !== 0 && number !== CURRENT_CHANNEL) {
      bytes.set(numberBytes(numbers.get(number) ?? removed, 4), offset)
    }
  }
}

const arrange = (image: Gd88Image, blocks: readonly Block[]): Gd88Image => {
  const start = zonesOffset(image)
  const count = blocks.reduce((sum, { channels }) => sum + channels.length, 0)
  const bytes = new Uint8Array(Math.ceil((start + (blocks.length + count) * RECORD_LENGTH) / PAGE_SIZE) * PAGE_SIZE)
  bytes.set(image.bytes.subarray(0, start))
  bytes.set(numberBytes(blocks.length, 2), ZONE_COUNT)
  bytes.set(numberBytes(count, 2), CHANNEL_COUNT)
  const numbers = new Map<number, number>()
  let next = blocks.length
  blocks.forEach(({ record, channels }, zone) => {
    const offset = start + zone * RECORD_LENGTH
    bytes.set(record, offset)
    bytes.set(numberBytes(zone + 1, 2), offset)
    bytes.set([...numberBytes(next + 1, 2), ...numberBytes(channels.length, 2)], offset + 0x0d)
    channels.forEach((channel, index) => {
      bytes.set(channel.record, start + next * RECORD_LENGTH)
      bytes.set(numberBytes(index + 1, 2), start + next * RECORD_LENGTH)
      if (channel.number !== null) {
        numbers.set(channel.number, zone + 1 + (index + 1) * 0x10000)
      }
      next++
    })
  })
  renumber(bytes, numbers)
  return { ...image, bytes, origins: blocks.map(({ channels }) => channels.map(({ origin }) => origin)) }
}

/** The list with an item moved to another place. */
export const moved = <T>(items: readonly T[], from: number, to: number): T[] => {
  const rest = items.filter((_, i) => i !== from)
  return [...rest.slice(0, to), ...items.slice(from, from + 1), ...rest.slice(to)]
}

/** "Zone 3": the first number, from the next place on, that no other one has. */
const freeName = (prefix: string, names: readonly string[]): string => {
  let number = names.length + 1
  while (names.includes(`${prefix} ${number}`)) {
    number++
  }
  return `${prefix} ${number}`
}

/** Digital, 144 MHz, low power, receiving only. */
const newChannel = (): Uint8Array => {
  const record = new Uint8Array(RECORD_LENGTH)
  record.set(numberBytes(144_000_000, 4), 0x0c)
  record.set(numberBytes(144_000_000, 4), 0x10)
  record.set([0x40, 0x01], 0x14)
  record[0x19] = 0x10
  record[0x1d] = 0x15
  return record
}

const named = (record: Uint8Array, offset: number, name: string): Uint8Array => {
  const copy = record.slice()
  copy.set(encodeName(name), offset)
  return copy
}

export const channelTotal = (image: Gd88Image): number => readNumber(image.bytes, CHANNEL_COUNT, 2)
const checkRoom = (image: Gd88Image): void => {
  if (channelTotal(image) >= MAX_CHANNELS) {
    throw new RangeError('no room for another channel')
  }
}

/** Adds a zone after the others, with one channel. */
export const addZone = (image: Gd88Image): Gd88Image => {
  checkRoom(image)
  const name = freeName('Zone', readZones(image).map((zone) => zone.name))
  const channel = { record: named(newChannel(), 2, 'CH 1'), number: null, origin: null }
  return arrange(image, [...blocksOf(image), { record: named(new Uint8Array(RECORD_LENGTH), 3, name), channels: [channel] }])
}

/** Removes a zone and its channels; the last zone stays. */
export const removeZone = (image: Gd88Image, zone: number): Gd88Image => {
  if (zoneCount(image) <= 1) {
    throw new RangeError('the last zone')
  }
  return arrange(image, blocksOf(image).filter((_, i) => i !== zone))
}

export const moveZone = (image: Gd88Image, from: number, to: number): Gd88Image => arrange(image, moved(blocksOf(image), from, to))

const editZone = (image: Gd88Image, zone: number, edit: (channels: Entry[]) => Entry[]): Gd88Image =>
  arrange(image, blocksOf(image).map((block, i) => (i === zone ? { ...block, channels: edit(block.channels) } : block)))

/** Adds a channel at the end of a zone: as the last one there, with another name. */
export const addChannel = (image: Gd88Image, zone: number): Gd88Image => {
  checkRoom(image)
  const name = freeName('CH', readChannels(image, zone).map((channel) => channel.name))
  return editZone(image, zone, (channels) => [
    ...channels,
    { record: named(channels.at(-1)?.record ?? newChannel(), 2, name), number: null, origin: null },
  ])
}

/** Removes a channel; the last one of a zone stays. */
export const removeChannel = (image: Gd88Image, zone: number, index: number): Gd88Image => {
  if (zoneChannels(image, zone).count <= 1) {
    throw new RangeError('the last channel of the zone')
  }
  return editZone(image, zone, (channels) => channels.filter((_, i) => i !== index))
}

export const moveChannel = (image: Gd88Image, zone: number, from: number, to: number): Gd88Image =>
  editZone(image, zone, (channels) => moved(channels, from, to))

const aligned = new WeakMap<Gd88Image, { loaded: Gd88Image; result: Gd88Image }>()

/**
 * The loaded image, with everything in it referring to channels and contacts by the numbers they have in
 * `image`: what to compare with and to restore from. It is asked for each channel, so the last one is kept.
 */
export const renumbered = (loaded: Gd88Image, image: Gd88Image): Gd88Image => {
  const kept = aligned.get(image)
  if (kept?.loaded === loaded) {
    return kept.result
  }
  let result = loaded
  if (image.contactOrigins) {
    result = renumberContacts(result, new Map(image.contactOrigins.map((origin, i) => [origin, i + 1])))
  }
  if (image.origins) {
    const numbers = new Map(
      image.origins.flatMap((zone, z) =>
        zone.flatMap((origin, i): [number, number][] =>
          origin === null ? [] : [[channelNumber(loaded, origin & 0xffff, origin >>> 16), channelNumber(image, z, i)]],
        ),
      ),
    )
    const bytes = result.bytes.slice()
    renumber(bytes, numbers)
    result = { ...result, bytes }
  }
  aligned.set(image, { loaded, result })
  return result
}

/** True when zones or channels were added, removed or moved, or a zone has another name. */
export const zonesChanged = (loaded: Gd88Image, image: Gd88Image): boolean => {
  const [before, after] = [readZones(loaded), readZones(image)]
  return (
    before.length !== after.length ||
    after.some(
      (zone, z) =>
        zone.name !== before[z]?.name ||
        zone.channelCount !== before[z].channelCount ||
        (image.origins?.[z] ?? []).some((origin, i) => origin !== z + i * 0x10000),
    )
  )
}

/** Puts back every zone and channel as loaded. A scan list does not get back a channel that was removed. */
export const restoreZones = (image: Gd88Image, loaded: Gd88Image): Gd88Image => {
  const numbers = new Map(blocksOf(image).flatMap(({ channels }) => channels.map((c) => [c.origin, c.number] as const)))
  return arrange(
    image,
    blocksOf(renumbered(loaded, image)).map((block) => ({
      ...block,
      channels: block.channels.map((c) => ({ ...c, number: numbers.get(c.origin) ?? null })),
    })),
  )
}
