/** A text for the user: its key in the locales/ files, and the values it holds. */
export interface Message {
  key: string
  values?: Readonly<Record<string, string | number | Message>>
}

/** What a value is called: a text to translate, or a string to show as it is (as the radio shows it). */
export type Label = string | Message

export const message = (key: string, values?: Message['values']): Message => (values ? { key, values } : { key })

/** A stored code whose meaning is not known. */
export const unknownCode = (code: number): Message => message('value.code', { code })

/** Outcome of an operation that can fail with a message meant for the user. */
export type Result<T> = { ok: true; value: T } | { ok: false; error: Message }

export const ok = <T>(value: T): Result<T> => ({ ok: true, value })

export const fail = <T>(error: string | Message, values?: Message['values']): Result<T> => ({
  ok: false,
  error: typeof error === 'string' ? message(error, values) : error,
})
