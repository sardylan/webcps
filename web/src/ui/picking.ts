// What the ticked rows of a table do together.

/**
 * The order of `count` items, by their old places, once the ones of `group` are put together where the item
 * `to` is: after it when they come down from `from`, else before it.
 */
export const orderMoved = (count: number, group: ReadonlySet<number>, from: number, to: number): number[] => {
  const all = Array.from({ length: count }, (_, i) => i)
  if (group.has(to)) {
    return all
  }
  const rest = all.filter((i) => !group.has(i))
  const at = rest.indexOf(to) + (from < to ? 1 : 0)
  return [...rest.slice(0, at), ...all.filter((i) => group.has(i)), ...rest.slice(at)]
}
