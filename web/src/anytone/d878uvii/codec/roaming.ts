// The channels of the roaming: repeaters of the same network, which the radio tries in turn. They are not the
// channels of the zones.

import { fail, ok, type Result } from '../../../codec/result'
import { isFrequency } from './channel'
import { bcdBytes, byteAt, patchImage, readBcd, type Area, type D878Image } from './image'
import { readName, recordOf, rename, ROAMING_CHANNELS, usedPlaces } from './tables'

export const ROAMING_CHANNEL_AREAS: readonly Area[] = [[0x1042000, 0x20], [0x1040000, 250 * 32]]
/** After the color codes 0–15. */
export const ANY_COLOR_CODE = 16
/** 0 and 1 are the time slots 1 and 2. */
export const ANY_SLOT = 2

export interface RoamingChannel {
  place: number
  name: string
  rxHz: number
  txHz: number
  colorCode: number
  slotCode: number
}

export const readRoamingChannels = (image: D878Image): RoamingChannel[] =>
  usedPlaces(image, ROAMING_CHANNELS).map((place) => {
    const record = recordOf(image, ROAMING_CHANNELS, place)
    return {
      place,
      name: readName(image, ROAMING_CHANNELS, place),
      rxHz: (readBcd(record, 0) ?? 0) * 10,
      txHz: (readBcd(record, 4) ?? 0) * 10,
      colorCode: byteAt(record, 8),
      slotCode: byteAt(record, 9),
    }
  })

/** Changes a channel in use. Fails, changing nothing, when it is not valid. */
export const writeRoamingChannel = (image: D878Image, stored: RoamingChannel, change: Partial<RoamingChannel>): Result<D878Image> => {
  const next = { ...stored, ...change }
  if ((next.rxHz !== stored.rxHz && !isFrequency(next.rxHz)) || (next.txHz !== stored.txHz && !isFrequency(next.txHz))) {
    return fail('anytone/d878uvii:error.frequency')
  }
  const renamed = rename(image, ROAMING_CHANNELS, stored.place, next.name)
  if (!renamed.ok) {
    return renamed
  }
  const start = ROAMING_CHANNELS.record(stored.place)
  return ok(
    patchImage(renamed.value, [
      ...(next.rxHz === stored.rxHz ? [] : [[start, bcdBytes(next.rxHz / 10)] as const]),
      ...(next.txHz === stored.txHz ? [] : [[start + 4, bcdBytes(next.txHz / 10)] as const]),
      [start + 8, [next.colorCode, next.slotCode]],
    ]),
  )
}
