// What of the memory a reading asks the radio for: first the bits that tell what is in use, then only that.

import { AREAS, bytesAt, type Area, type D878Image } from './image'
import { message, type Message } from '../../../codec/result'
import { readMembers, ZONE_KIND } from './members'
import { messageAt, usedMessages } from './messages'
import { CHANNELS, RADIO_IDS, ROAMING_CHANNELS, ROAMING_ZONES, readName, RX_GROUPS, SCAN_LISTS, TALK_GROUPS, usedPlaces, ZONES } from './tables'

/** What tells the items in use of every table, and the settings and the small tables, which are always read. */
export const FIRST_AREAS: readonly Area[] = [
  [0x2480000, 0x230],
  [0x24c0000, 0x12a0],
  [0x24c1300, 0xa00],
  [0x24c2000, 0x610],
  [0x24c4000, 0x4000],
  [0x24c8000, 0x20],
  [0x2640000, 0x4f0],
  [0x1042000, 0x20],
  [0x1042080, 0x10],
  [0x1640000, 0x640],
  [0x1640800, 0x90],
  // The general settings, the channel selected in each zone, the DTMF codes, the startup text and password.
  [0x2500000, 0x100],
  [0x2500100, 0x400],
  [0x2500500, 0x100],
  [0x2500600, 0x30],
  [0x2501000, 0x240],
  [0x2501280, 0x30],
  [0x2501400, 0x80],
  [0x2501800, 0x100],
  [0x2504000, 0x400],
  [0x2582000, 0x20],
  [0x25c0000, 0xb30],
  [0x25c0c00, 0xff0],
  [0x25c1c00, 0x20],
  // The two VFOs, as channels: they refer to talk groups, IDs, lists and keys too.
  [0xfc0800, 0x80],
  [0xfc2800, 0x80],
  [0x2900000, 0x180],
  [0x2940000, 0xc00],
]

/** Requests keep to blocks of this many bytes, as the memory is organised. */
const BLOCK = 16
const down = (address: number): number => address - (address % BLOCK)
const up = (address: number): number => down(address + BLOCK - 1)

/** The areas of everything in use, in an image that holds the FIRST_AREAS; ones that touch are joined. */
export const areasInUse = (image: D878Image): Area[] => {
  const found: [start: number, end: number][] = []
  for (const table of [CHANNELS, ZONES, SCAN_LISTS, RX_GROUPS, TALK_GROUPS, RADIO_IDS, ROAMING_CHANNELS, ROAMING_ZONES]) {
    for (const place of usedPlaces(image, table)) {
      const start = table.record(place)
      found.push([down(start), up(start + table.length)])
      if (table === CHANNELS) found.push([start + 0x2000, start + 0x2000 + table.length])
      if (table === ZONES) found.push([table.name(place), table.name(place) + 32])
    }
  }
  for (const place of usedMessages(image)) found.push([messageAt(place), messageAt(place) + 0x100])
  const talkGroups = usedPlaces(image, TALK_GROUPS).length
  // The order of the talk groups, with the empty block that ends it, and their list by ID.
  found.push([0x2600000, up(0x2600000 + talkGroups * 4) + BLOCK], [0x4800000, up(0x4800000 + talkGroups * 8)])
  const joined: [start: number, end: number][] = []
  for (const [start, end] of found.sort(([a], [b]) => a - b)) {
    const last = joined.at(-1)
    if (last && start <= last[1]) last[1] = Math.max(last[1], end)
    else joined.push([start, end])
  }
  return joined.filter(([start, end]) => end > start).map(([start, end]) => [start, end - start])
}

/** The most a reading asks for, before the radio tells what is in use. */
export const MOST_BYTES = AREAS.reduce((sum, [, length]) => sum + length, 0)

/** Why this image cannot be written, or null. How the radio takes these is not known, so none is ever sent. */
export const notWritable = (image: D878Image): Message | null => {
  // Files saved before the VFOs were read: writing one would leave the radio without them.
  if ([4_000, 4_001].some((place) => bytesAt(image, CHANNELS.record(place), CHANNELS.length).every((byte) => byte === 0xff))) {
    return message('anytone/d878uvii:blocked.noVfo')
  }
  for (const table of [CHANNELS, ZONES, TALK_GROUPS, RADIO_IDS]) {
    if (usedPlaces(image, table).length === 0) return message('anytone/d878uvii:blocked.none')
  }
  const empty = usedPlaces(image, ZONES).find((place) => readMembers(image, ZONE_KIND, place).length === 0)
  return empty === undefined ? null : message('anytone/d878uvii:blocked.emptyZone', { zone: readName(image, ZONES, empty) })
}
