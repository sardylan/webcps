/** Throws unless `from` has each of `places` once, in any order. */
export const checkOrder = (places: readonly number[], from: readonly number[]): void => {
  const left = new Set(places)
  if (from.length !== places.length || !from.every((place) => left.delete(place))) {
    throw new RangeError('not every item once')
  }
}
