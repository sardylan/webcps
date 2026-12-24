/** Outcome of an operation that can fail with a message meant for the user. */
export type Result<T> = { ok: true; value: T } | { ok: false; error: string }

export const ok = <T>(value: T): Result<T> => ({ ok: true, value })

export const fail = <T>(error: string): Result<T> => ({ ok: false, error })
