// What refers to what. Everything refers to an item by its place, so whoever moves or removes one changes these too
// (arrange.ts). Everything known of this memory that refers to an item is here, the two VFOs included.

import { byteAt, bytesAt, numberBytes, readBcd, readNumber, type D878Image, type Patch } from './image'
import { GROUP_KIND, readMembers, ROAMING_KIND, SCAN_KIND, STARTUP, ZONE_KIND, type ListKind } from './members'
import { MESSAGES_ID } from './messages'
import { CHANNEL_KEYS, GPS_ROAMING, gpsZoneAt, HOT_KEY_COUNT, hotKeyAt, OFFSET_REFERENCES, QUICK_CALLS_AT } from './rowTables'
import { ALARM_CHANNELS, ALARM_CODE, CURRENT_CHANNEL, DIGITAL_APRS, ROAMING_REFERENCE, ZONE_REFERENCES } from './settings'
import { CHANNELS, RADIO_IDS, ROAMING_ZONES, RX_GROUPS, SCAN_LISTS, TALK_GROUPS, usedPlaces, ZONES } from './tables'

export interface Reference {
  address: number
  size: 1 | 2 | 4
  /** The place it names; what is stored may be 1 more. */
  place: number
  bias: 0 | 1
  /** What is stored once the item is gone; `first` is the place of the first one left. */
  lost: (first: number) => Patch[]
}

const reference = (image: D878Image, address: number, size: 1 | 2 | 4, lost: number | 'first', bias: 0 | 1 = 0): Reference => ({
  address,
  size,
  place: readNumber(bytesAt(image, address, size), 0, size) - bias,
  bias,
  lost: (first) => [[address, numberBytes(lost === 'first' ? first : lost, size)]],
})

/** The channels that hold something, also switched off, and the two VFOs, which follow them. */
const channelRecords = (image: D878Image): { start: number; record: Uint8Array }[] =>
  Array.from({ length: CHANNELS.count + 2 }, (_, place) => CHANNELS.record(place))
    .map((start) => ({ start, record: bytesAt(image, start, CHANNELS.length) }))
    .filter(({ record }) => readBcd(record, 0) !== null)

const ofChannels = (image: D878Image, at: number, size: 1 | 4, lost: number | 'first', bias: 0 | 1 = 0): Reference[] =>
  channelRecords(image).map(({ start }) => reference(image, start + at, size, lost, bias))

/** A signalling code: whoever sends one that is gone is left with no signalling. */
const codes = (image: D878Image, signalling: number, at: number, alarmType: number | null): Reference[] => {
  const quickCalls = [0, 1, 2, 3].map((i) => QUICK_CALLS_AT + i * 2).filter((address) => bytesAt(image, address, 1)[0] === signalling)
  return [
    ...channelRecords(image)
      .filter(({ record }) => byteAt(record, 0x1a) >> 4 === signalling)
      .map(({ start, record }) => ({ ...reference(image, start + at, 1, 0), lost: (): Patch[] => [[start + 0x1a, [byteAt(record, 0x1a) & 0x0f]], [start + at, [0]]] })),
    ...quickCalls.map((address) => ({ ...reference(image, address + 1, 1, 0), lost: (): Patch[] => [[address, [0, 0xff]]] })),
    ...(bytesAt(image, ALARM_CODE, 1)[0] === alarmType ? [{ ...reference(image, ALARM_CODE + 1, 1, 0), lost: (): Patch[] => [[ALARM_CODE, [0, 0]]] }] : []),
  ]
}

const HOT_TEXT = 3
const STATUS = 5
/** The hot keys that make a digital call: its kind, and where each names what it calls and what it sends. */
const digitalHotKeys = (image: D878Image): { call: number; contact: number; text: number }[] =>
  Array.from({ length: HOT_KEY_COUNT }, (_, place) => hotKeyAt(place)).flatMap((at) => {
    const [does, , callType, call = 0xff] = bytesAt(image, at, 4)
    return does === 0 && callType === 1 && call !== 0xff ? [{ call, contact: at + 4, text: at + 8 }] : []
  })
const textsOfHotKeys = (image: D878Image, kind: number): Reference[] =>
  digitalHotKeys(image).filter(({ call }) => call === kind).map(({ text }) => reference(image, text, 1, 0xff))

/** Everything but the members of the lists, by the id of the table. */
const REFERENCES: Readonly<Record<string, (image: D878Image) => Reference[]>> = {
  [CHANNELS.id]: (image) => [
    ...usedPlaces(image, SCAN_LISTS).flatMap((place) => [2, 4].map((at) => reference(image, SCAN_LISTS.record(place) + at, 2, 0xffff, 1))),
    ...DIGITAL_APRS.map(({ channel }) => reference(image, channel, 2, CURRENT_CHANNEL)),
    ...ALARM_CHANNELS.map((address) => reference(image, address, 2, 'first')),
  ],
  [TALK_GROUPS.id]: (image) => [...ofChannels(image, 0x14, 4, 'first'), ...digitalHotKeys(image).map(({ contact }) => reference(image, contact, 4, 0xffffffff))],
  [RADIO_IDS.id]: (image) => ofChannels(image, 0x18, 1, 'first'),
  [SCAN_LISTS.id]: (image) => ofChannels(image, 0x1b, 1, 0xff),
  [RX_GROUPS.id]: (image) => ofChannels(image, 0x1c, 1, 0xff),
  // The last two are the priority zones, which may be none. A startup zone also tells the position of its channel.
  [ZONES.id]: (image) =>
    ZONE_REFERENCES.map((address, i) => {
      const found = reference(image, address, 1, i < 4 ? 'first' : 0xff)
      const channel = STARTUP.find(([zone]) => zone === address)?.[1]
      return channel === undefined || bytesAt(image, channel, 1)[0] === 0xff ? found : { ...found, lost: (first: number) => [...found.lost(first), [channel, [0]] as const] }
    }),
  [ROAMING_ZONES.id]: (image) => [reference(image, ROAMING_REFERENCE, 1, 'first'), ...GPS_ROAMING.used(image).map((place) => reference(image, gpsZoneAt(place), 1, 0xff))],
  [MESSAGES_ID]: (image) => textsOfHotKeys(image, HOT_TEXT),
  statusMessages: (image) => textsOfHotKeys(image, STATUS),
  basicKeys: (image) => ofChannels(image, CHANNEL_KEYS.basic, 1, 0, 1),
  aesKeys: (image) => ofChannels(image, CHANNEL_KEYS.aes, 1, 0, 1),
  arc4Keys: (image) => ofChannels(image, CHANNEL_KEYS.arc4, 1, 0, 1),
  offsets: (image) => OFFSET_REFERENCES.map((address) => reference(image, address, 1, 0xff)),
  dtmfCodes: (image) => codes(image, 1, 0x1f, 1),
  twoToneCodes: (image) => codes(image, 2, 0x1d, null),
  fiveToneCodes: (image) => codes(image, 3, 0x1e, 2),
}

/** What names an item by its place; the codes in place of one, such as "the current channel", are left out. */
export const referencesTo = (image: D878Image, id: string, count: number): Reference[] =>
  (REFERENCES[id]?.(image) ?? []).filter(({ place }) => place >= 0 && place < count)

/** True for the items that something can name. */
export const canBeNamed = (id: string): boolean => id in REFERENCES || listsOf(id).length > 0

/** The lists whose members are items of a table. */
export const listsOf = (id: string): ListKind[] => [ZONE_KIND, SCAN_KIND, GROUP_KIND, ROAMING_KIND].filter((list) => list.of.id === id)

/** The channels that a list or a setting names, which cannot be switched off. */
export const channelsReferredTo = (image: D878Image): ReadonlySet<number> =>
  new Set([
    ...referencesTo(image, CHANNELS.id, CHANNELS.count).map(({ place }) => place),
    ...listsOf(CHANNELS.id).flatMap((list) => usedPlaces(image, list.table).flatMap((place) => readMembers(image, list, place))),
  ])
