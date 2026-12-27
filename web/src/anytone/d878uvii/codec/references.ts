// What refers to what: an item that others refer to is not removed, and putting back one part of the memory as it
// was loaded must not leave references to items that are no longer there.

import { byteAt, bytesAt, numberBytes, patchImage, type D878Image, type Patch } from './image'
import { readChannel } from './channel'
import { GROUP_KIND, readMembers, readScanOptions, ROAMING_KIND, SCAN_KIND, SELECTED_CHANNEL, writeMembers, writeScanOptions, ZONE_KIND } from './members'
import { hotKeyContacts, lostRoamingPlaces } from './rowTables'
import { aprsChannels, CURRENT_CHANNEL, DIGITAL_APRS, ROAMING_REFERENCE, ZONE_REFERENCES } from './settings'
import { CHANNELS, isUsed, RADIO_IDS, recordOf, ROAMING_CHANNELS, ROAMING_ZONES, RX_GROUPS, SCAN_LISTS, TALK_GROUPS, usedPlaces, ZONES, type Table } from './tables'

const channelsOfLists = (image: D878Image): (number | null)[] => [
  ...[ZONE_KIND, SCAN_KIND].flatMap((kind) => usedPlaces(image, kind.table).flatMap((place) => readMembers(image, kind, place))),
  ...usedPlaces(image, SCAN_LISTS).flatMap((place) => {
    const { first, second } = readScanOptions(image, place)
    return [first, second]
  }),
]

/** The places of a table that something in use refers to. */
export const referredTo = (image: D878Image, table: Table): ReadonlySet<number | null> => {
  // The settings that name a removed zone take another one (dropLost).
  if (table === ZONES || table === ROAMING_ZONES) {
    return new Set()
  }
  if (table === ROAMING_CHANNELS) {
    return new Set(usedPlaces(image, ROAMING_ZONES).flatMap((place) => readMembers(image, ROAMING_KIND, place)))
  }
  if (table === CHANNELS) {
    return new Set([...channelsOfLists(image), ...aprsChannels(image)])
  }
  const channels = usedPlaces(image, CHANNELS).map((place) => readChannel(image, place))
  const digital = channels.filter((c) => c.type !== 'analog')
  return new Set(
    table === SCAN_LISTS
      ? channels.map((c) => c.scanList)
      : table === RX_GROUPS
        ? channels.map((c) => c.rxGroup)
        : table === RADIO_IDS
          ? digital.map((c) => c.radioId)
          : [...digital.map((c) => c.talkGroup), ...hotKeyContacts(image).map((key) => key.talkGroup), ...usedPlaces(image, RX_GROUPS).flatMap((place) => readMembers(image, GROUP_KIND, place))],
  )
}

/** The settings that name a zone or a channel no longer there: the first zone instead, none, or the current channel. */
const lostSettings = (image: D878Image): Patch[] => {
  const [firstZone = 0, firstRoaming = 0] = [usedPlaces(image, ZONES)[0], usedPlaces(image, ROAMING_ZONES)[0]]
  const lost = (address: number, table: Table): boolean => {
    const place = byteAt(bytesAt(image, address, 1), 0)
    return place !== 0xff && !isUsed(image, table, place)
  }
  return [
    // The last two are the priority zones, which may be none.
    ...ZONE_REFERENCES.flatMap((address, i): Patch[] => (lost(address, ZONES) ? [[address, [i < 4 ? firstZone : 0xff]]] : [])),
    ...(lost(ROAMING_REFERENCE, ROAMING_ZONES) ? [[ROAMING_REFERENCE, [firstRoaming]] as const] : []),
    ...aprsChannels(image).flatMap((channel, i): Patch[] => {
      const entry = DIGITAL_APRS[i]
      return entry && channel < CHANNELS.count && !isUsed(image, CHANNELS, channel) ? [[entry.channel, numberBytes(CURRENT_CHANNEL, 2)]] : []
    }),
  ]
}

/** Drops the references to items not in use; a digital channel takes the first talk group and radio ID instead. */
export const dropLost = (image: D878Image): D878Image => {
  let next = image
  for (const kind of [ZONE_KIND, SCAN_KIND, GROUP_KIND, ROAMING_KIND]) {
    for (const place of usedPlaces(image, kind.table)) {
      const members = readMembers(image, kind, place)
      const kept = members.filter((member) => isUsed(image, kind.of, member))
      if (kept.length < members.length) {
        next = writeMembers(next, kind, place, kept)
      }
    }
  }
  for (const place of usedPlaces(image, SCAN_LISTS)) {
    const options = readScanOptions(image, place)
    const lost = (channel: number | null): boolean => channel !== null && channel !== SELECTED_CHANNEL && !isUsed(image, CHANNELS, channel)
    if (lost(options.first) || lost(options.second)) {
      next = writeScanOptions(next, place, { ...options, first: lost(options.first) ? null : options.first, second: lost(options.second) ? null : options.second })
    }
  }
  const firstTalkGroup = usedPlaces(image, TALK_GROUPS)[0] ?? 0
  const firstRadioId = usedPlaces(image, RADIO_IDS)[0] ?? 0
  const patches = usedPlaces(image, CHANNELS).flatMap((place): Patch[] => {
    const start = CHANNELS.record(place)
    const channel = readChannel(image, place)
    const digital = channel.type !== 'analog'
    const none = (at: number, table: Table): Patch[] => {
      const value = byteAt(recordOf(image, CHANNELS, place), at)
      return value === 0xff || isUsed(image, table, value) ? [] : [[start + at, [0xff]]]
    }
    return [
      ...none(0x1b, SCAN_LISTS),
      ...none(0x1c, RX_GROUPS),
      ...(digital && !isUsed(image, TALK_GROUPS, channel.talkGroup) ? [[start + 0x14, numberBytes(firstTalkGroup, 4)] as const] : []),
      ...(digital && !isUsed(image, RADIO_IDS, channel.radioId) ? [[start + 0x18, [firstRadioId]] as const] : []),
    ]
  })
  const hotKeys = hotKeyContacts(image).flatMap(({ address, talkGroup }): Patch[] => (isUsed(image, TALK_GROUPS, talkGroup) ? [] : [[address, [0xff, 0xff, 0xff, 0xff]]]))
  return patchImage(next, [...patches, ...lostSettings(image), ...hotKeys, ...lostRoamingPlaces(image)])
}
