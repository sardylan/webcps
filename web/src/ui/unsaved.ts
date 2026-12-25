// What the user would lose by leaving the page or loading another image.

import { tr } from '../i18n'
import type { ModelImage } from './model'

/** True when two images hold the same memory, however they were made. */
export const sameMemory = (a: ModelImage, b: ModelImage): boolean =>
  a === b || (a.bytes.length === b.bytes.length && a.bytes.every((x, i) => x === b.bytes[i]))

/** The changes in words: "2 changed channels and changed settings". */
export const changesText = (channels: number, settings: boolean): string =>
  tr(settings ? (channels > 0 ? 'changes.both' : 'changes.settings') : 'changes.channels', { count: channels })
