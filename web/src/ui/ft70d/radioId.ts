// The identification of the last FT-70D read with this page, kept in the browser. Bare
// buffers and some .ft70d files do not hold one, so the page sends the one of the radio it last read instead.

import { isIdentification } from '../../codec/ft70d/image'

export const RADIO_ID_KEY = 'webcps.ft70d.radio-id.v1'

/** The identification stored as hex, or null when it is missing or not an FT-70D's. */
export const parseRadioId = (stored: string | null): Uint8Array | null => {
  if (stored === null || !/^[0-9a-f]{20}$/.test(stored)) {
    return null
  }
  const id = Uint8Array.from(stored.match(/../g) ?? [], (h) => parseInt(h, 16))
  return isIdentification(id) ? id : null
}

export const formatRadioId = (id: Uint8Array): string => Array.from(id, (b) => b.toString(16).padStart(2, '0')).join('')

/** The identification of the last radio read, or null; null too when storage is not available. */
export const lastRadioId = (): Uint8Array | null => {
  try {
    return parseRadioId(window.localStorage.getItem(RADIO_ID_KEY))
  } catch {
    return null
  }
}

/** Remembers the identification of a radio just read; does nothing when storage is not available. */
export const rememberRadioId = (id: Uint8Array): void => {
  try {
    window.localStorage.setItem(RADIO_ID_KEY, formatRadioId(id))
  } catch {
    // Storage blocked or full: a file without identification cannot be written next time.
  }
}
