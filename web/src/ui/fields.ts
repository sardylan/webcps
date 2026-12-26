// Text fields that drop, as they are typed or pasted, what they may not hold. Shared by the
// channel dialogs of every radio.

import type { ChangeEvent } from 'react'
import { flushSync } from 'react-dom'

/** A field's text after filtering, and where its caret goes. */
export interface Fitted {
  text: string
  caret: number
}

/**
 * Keeps the characters a field may hold, up to `max`. `character` gives the one to keep for the one
 * typed (it may change its case), or null to drop it. The text just typed or pasted ends at the
 * caret, so the excess is cut there: the text after the caret is never pushed out.
 */
export const fitText = (value: string, caret: number, character: (c: string) => string | null, max: number): Fitted => {
  const keep = (text: string) => [...text].map(character).filter((c): c is string => c !== null)
  const before = keep(value.slice(0, caret))
  const after = keep(value.slice(caret)).slice(0, max)
  const kept = before.slice(0, Math.max(0, max - after.length))
  return { text: [...kept, ...after].join(''), caret: kept.join('').length }
}

/**
 * Change handler of a text field that drops what it may not hold as it is typed or pasted; the
 * caret stays after what was kept. `onDrop` tells whether something was dropped.
 */
export const filteredInput =
  (fit: (value: string, caret: number) => Fitted, set: (text: string) => void, onDrop?: (dropped: boolean) => void) =>
  (e: ChangeEvent<HTMLInputElement>): void => {
    const input = e.target
    const fitted = fit(input.value, input.selectionStart ?? input.value.length)
    if (fitted.text === input.value) {
      onDrop?.(false)
      set(fitted.text)
      return
    }
    flushSync(() => {
      onDrop?.(true)
      set(fitted.text)
    })
    input.setSelectionRange(fitted.caret, fitted.caret)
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

/** The same, with a + or - allowed at the start, for a shift from another frequency. */
export const fitShift = (value: string, caret: number): Fitted => {
  const sign = /^[+-]/.exec(value)?.[0] ?? ''
  const { text, caret: kept } = fitDecimal(value, caret)
  return { text: sign + text, caret: kept + (caret > 0 ? sign.length : 0) }
}
