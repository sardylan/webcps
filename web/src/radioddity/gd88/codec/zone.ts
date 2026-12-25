// The zones of the GD-88: each has its own channels (channel.ts).

import { fail, ok, type Result } from '../../../codec/result'
import { patchImage, RECORD_LENGTH, zoneChannels, zoneCount, zonesOffset, type Gd88Image } from './image'
import { checkName, decodeName, encodeName, NAME_LENGTH } from './name'

export interface Zone {
  /** Place of the zone, from 0. */
  index: number
  name: string
  channelCount: number
}

const nameOffset = (image: Gd88Image, index: number): number => zonesOffset(image) + index * RECORD_LENGTH + 3

export const readZones = (image: Gd88Image): Zone[] =>
  Array.from({ length: zoneCount(image) }, (_, index) => {
    const offset = nameOffset(image, index)
    return { index, name: decodeName(image.bytes.subarray(offset, offset + NAME_LENGTH)), channelCount: zoneChannels(image, index).count }
  })

export const renameZone = (image: Gd88Image, index: number, name: string): Result<Gd88Image> => {
  const zone = readZones(image)[index]
  if (!zone) {
    throw new RangeError(`no zone ${index}`)
  }
  const wrong = checkName(name, zone.name)
  return wrong ? fail(wrong) : ok(name === zone.name ? image : patchImage(image, nameOffset(image, index), encodeName(name)))
}
