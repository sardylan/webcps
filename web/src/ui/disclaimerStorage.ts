// Whether the user accepted the disclaimer shown on the first page opened (Disclaimer.tsx), kept in the browser.

/** Bumped when the text changes in substance, so that it is shown again. */
const ACCEPTED_KEY = 'webcps.disclaimer-accepted.v1'

/** True once the user accepted the disclaimer in this browser; false when storage is not available. */
export const disclaimerAccepted = (): boolean => {
  try {
    return window.localStorage.getItem(ACCEPTED_KEY) === 'yes'
  } catch {
    return false
  }
}

export const rememberDisclaimerAccepted = (): void => {
  try {
    window.localStorage.setItem(ACCEPTED_KEY, 'yes')
  } catch {
    // Storage blocked: the disclaimer is shown again next time.
  }
}
