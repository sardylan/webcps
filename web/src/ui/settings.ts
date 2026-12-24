// Display settings kept in the browser's local storage (frontend.md §5).
// Only how the list is shown is stored, never data from the loaded file.
// Each tab lists at most 518 slots, a fixed bound, so it has no item-count selector or paging
// (frontend.md §3 is for lists that grow without bound).

import { deviceById, type DeviceId } from '../devices'

export type Show = 'enabled' | 'all'

/** A tab of the editor: a group of channels of the radio (its id), or 'settings'. */
export type Tab = string

const TAB_ID = /^[A-Za-z0-9-]{1,20}$/

export interface Settings {
  /** Open tab: a group of channels (side A or B of an FTM-100D…), or the radio settings. */
  tab: Tab
  show: Show
  search: string
  /** The radio opened last, marked in the list of radios. */
  device: DeviceId | null
}

export const DEFAULT_SETTINGS: Settings = { tab: 'A', show: 'all', search: '', device: null }

export const STORAGE_KEY = 'webcps.settings.v3'

const oneOf = <T>(allowed: readonly T[], value: unknown, fallback: T): T =>
  allowed.includes(value as T) ? (value as T) : fallback

/** Reads stored settings; anything missing or invalid falls back to its default. */
export const parseSettings = (text: string | null): Settings => {
  const parsed: unknown = (() => {
    try {
      return text === null ? null : JSON.parse(text)
    } catch {
      return null
    }
  })()
  const stored = typeof parsed === 'object' && parsed !== null ? (parsed as Record<string, unknown>) : {}
  return {
    tab: typeof stored.tab === 'string' && TAB_ID.test(stored.tab) ? stored.tab : DEFAULT_SETTINGS.tab,
    show: oneOf<Show>(['enabled', 'all'], stored.show, DEFAULT_SETTINGS.show),
    search: typeof stored.search === 'string' ? stored.search.slice(0, 50) : DEFAULT_SETTINGS.search,
    device: deviceById(stored.device)?.id ?? DEFAULT_SETTINGS.device,
  }
}

/** Loads the settings; works with the defaults when storage is not available. */
export const readSettings = (): Settings => {
  try {
    return parseSettings(window.localStorage.getItem(STORAGE_KEY))
  } catch {
    return DEFAULT_SETTINGS
  }
}

/** Saves the settings; does nothing when storage is not available. */
export const writeSettings = (settings: Settings): void => {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(settings))
  } catch {
    // Storage blocked or full: the settings stay for this visit only.
  }
}
