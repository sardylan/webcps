// Moves the radio's own IDs. A channel refers to its ID by place, so the channels change too, the ones switched off
// included.
//
// shortcut: the two VFOs also refer to an ID, and are not read; read and change them too before writing is added.

import { byteAt, patchImage, type D878Image, type Patch } from './image'
import { CHANNELS, RADIO_IDS, recordOf, usedPlaces } from './tables'

/** Where the place of the radio ID is in a channel. */
const CHANNEL_RADIO_ID = 0x18

const originsOf = (image: D878Image): readonly number[] => image.radioIdOrigins ?? Array.from({ length: RADIO_IDS.count }, (_, place) => place)

/** Changes the IDs the channels refer to; `places` has the new place of each one, by the old one. */
const renumber = (image: D878Image, places: readonly number[]): D878Image =>
  patchImage(
    image,
    Array.from({ length: CHANNELS.count }, (_, channel) => channel).flatMap((channel): Patch[] => {
      const old = byteAt(recordOf(image, CHANNELS, channel), CHANNEL_RADIO_ID)
      const place = places[old]
      return place === undefined || place === old ? [] : [[CHANNELS.record(channel) + CHANNEL_RADIO_ID, [place]]]
    }),
  )

/** Puts the IDs in use in another order, given as the places they have now. Together they keep the same places. */
export const orderRadioIds = (image: D878Image, order: readonly number[]): D878Image => {
  const used = usedPlaces(image, RADIO_IDS)
  if (order.length !== used.length || used.some((place) => !order.includes(place))) {
    throw new RangeError('not every radio ID once')
  }
  const places = Array.from({ length: RADIO_IDS.count }, (_, place) => place)
  const origins = originsOf(image)
  const radioIdOrigins = [...origins]
  const records = used.map((to, i): Patch => {
    const from = order[i] ?? to
    places[from] = to
    radioIdOrigins[to] = origins[from] ?? from
    return [RADIO_IDS.record(to), recordOf(image, RADIO_IDS, from).slice()]
  })
  return { ...patchImage(renumber(image, places), records), radioIdOrigins }
}

/** Makes the channels refer to the IDs where they were when loaded, before those are put back. */
export const forgetRadioIdOrder = (image: D878Image): D878Image =>
  image.radioIdOrigins ? { ...renumber(image, image.radioIdOrigins), radioIdOrigins: undefined } : image

/** A channel as it was loaded, with its radio ID where that one is now. */
export const loadedChannel = (image: D878Image, loaded: D878Image, channel: number): Uint8Array => {
  const record = recordOf(loaded, CHANNELS, channel).slice()
  const place = image.radioIdOrigins?.indexOf(byteAt(record, CHANNEL_RADIO_ID)) ?? -1
  if (place !== -1) {
    record[CHANNEL_RADIO_ID] = place
  }
  return record
}
