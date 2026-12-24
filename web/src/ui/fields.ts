// Text fields that drop, as they are typed or pasted, what they may not hold. Shared by the
// channel dialogs of every radio.

/** A field's text after filtering, and where its caret goes. */
export interface Fitted {
  text: string
  caret: number
}

/**
 * Applied to a frequency field as it changes: keeps digits and one decimal point. A comma, the
 * decimal key of some keyboards, becomes a point; a second point is dropped.
 */
export const fitDecimal = (value: string, caret: number): Fitted => {
  let text = ''
  let kept = 0
  ;[...value].forEach((c, i) => {
    const char = c === ',' ? '.' : c
    if ((char >= '0' && char <= '9') || (char === '.' && !text.includes('.'))) {
      text += char
      kept += i < caret ? 1 : 0
    }
  })
  return { text, caret: kept }
}
