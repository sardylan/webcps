// Which channels a tab shows: filtering and search, done by the page since the application
// has no backend (doc/architecture.md).

import { formatMhz } from '../codec/frequency'
import type { ChannelView } from './model'
import type { Settings } from './settings'

/** How the list is filtered. */
export type Filters = Pick<Settings, 'tab' | 'show' | 'search'>

const matches = (channel: ChannelView, label: string, search: string): boolean => {
  const needle = search.trim().toLowerCase()
  return (
    needle === '' ||
    label.toLowerCase() === needle ||
    channel.name.toLowerCase().includes(needle) ||
    // Slots never programmed all hold the same default frequency: only enabled ones match.
    (channel.used && formatMhz(channel.rxHz).startsWith(needle))
  )
}

/**
 * Channels of the open tab that pass the filters, in slot order. Slots in `changed` pass the
 * "enabled" filter even when disabled, so a channel switched off stays in view to be switched
 * back on.
 */
export const filterChannels = (
  channels: readonly ChannelView[],
  filters: Filters,
  tabOf: (slot: number) => string,
  slotLabel: (slot: number) => string,
  changed: ReadonlySet<number> = new Set(),
): ChannelView[] =>
  channels.filter(
    (c) =>
      tabOf(c.slot) === filters.tab &&
      (filters.show === 'all' || c.used || changed.has(c.slot)) &&
      matches(c, slotLabel(c.slot), filters.search),
  )

/** Number of enabled channels of a tab, for the tab labels. */
export const enabledCount = (channels: readonly ChannelView[], tab: string, tabOf: (slot: number) => string): number =>
  channels.filter((c) => c.used && tabOf(c.slot) === tab).length
