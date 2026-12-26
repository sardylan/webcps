// How long a cable transfer takes, for its dialog.

/** When some bytes had been transferred, in milliseconds. */
export interface Mark {
  at: number
  done: number
}

/** Too little time passed to tell the speed. */
const SETTLE_MS = 3_000

/** The time left at the average speed since `start`, or null while it cannot be told. */
export const timeLeft = (start: Mark, now: Mark, total: number): number | null => {
  const [time, bytes] = [now.at - start.at, now.done - start.done]
  return time < SETTLE_MS || bytes <= 0 ? null : (time * (total - now.done)) / bytes
}

/** A duration by its two largest units, such as "2 hr 5 min". */
export const durationText = (ms: number, language: string): string => {
  const seconds = Math.round(ms / 1000)
  // Seconds do not matter in a transfer of hours.
  const minutes = seconds < 3600 ? Math.floor(seconds / 60) : Math.round(seconds / 60)
  const parts: [number, string][] =
    minutes >= 60 ? [[Math.floor(minutes / 60), 'hour'], [minutes % 60, 'minute']] : [[minutes, 'minute'], [seconds % 60, 'second']]
  return parts
    .filter(([value], i) => value > 0 || (i === 1 && seconds === 0))
    .map(([value, unit]) => new Intl.NumberFormat(language, { style: 'unit', unit, unitDisplay: 'short' }).format(value))
    .join(' ')
}

/** The time of the day, with the day of the week when it is not today. */
export const clockText = (at: number, now: number, language: string): string =>
  new Intl.DateTimeFormat(language, {
    hour: 'numeric',
    minute: '2-digit',
    ...(new Date(at).toDateString() === new Date(now).toDateString() ? {} : { weekday: 'long' }),
  }).format(at)
