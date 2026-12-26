// The shared editor numbers channels with one slot; the GD-88 has them by zone.

/** More channels than the whole radio holds, so that zones never share a slot. */
const SLOTS_PER_ZONE = 10_000

export const slotOf = (zone: number, index: number): number => zone * SLOTS_PER_ZONE + index
export const placeOf = (slot: number): { zone: number; index: number } => ({
  zone: Math.floor(slot / SLOTS_PER_ZONE),
  index: slot % SLOTS_PER_ZONE,
})
/** "2-1": the first channel of the second zone. */
export const slotLabel = (slot: number): string => `${placeOf(slot).zone + 1}-${placeOf(slot).index + 1}`
