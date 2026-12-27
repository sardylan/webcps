import { useEffect, useState } from 'react'
import type { Message, Result } from '../../../codec/result'
import { textOf } from '../../../i18n'
import { filteredInput, fitText } from '../../../ui/fields'
import type { D878Image } from '../codec/image'

interface Props {
  label: string
  value: string
  character: (c: string) => string | null
  max: number
  numeric?: boolean
  write: (text: string) => Result<D878Image>
  onSave: (image: D878Image) => void
  onTyped: (typed: boolean) => void
}

/** A text stored when the field is left, or with Enter; one that is not valid stays, with what is wrong. */
export function TextField({ label, value, character, max, numeric = false, write, onSave, onTyped }: Props) {
  /** What is typed and not stored yet, or null. */
  const [typed, setTyped] = useState<string | null>(null)
  const [error, setError] = useState<Message | null>(null)

  useEffect(() => () => onTyped(false), [onTyped])

  const store = () => {
    const result = typed === null || typed === value ? null : write(typed)
    if (result && !result.ok) {
      setError(result.error)
      return
    }
    setTyped(null)
    setError(null)
    onTyped(false)
    if (result) {
      onSave(result.value)
    }
  }

  return (
    <>
      <input
        aria-label={label}
        aria-invalid={error !== null}
        value={typed ?? value}
        inputMode={numeric ? 'numeric' : undefined}
        spellCheck={false}
        autoComplete="off"
        onChange={filteredInput((text, caret) => fitText(text, caret, character, max), (text) => {
          setTyped(text)
          onTyped(text !== value)
        })}
        onBlur={store}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            store()
          } else if (e.key === 'Escape') {
            setTyped(null)
            setError(null)
            onTyped(false)
          }
        }}
      />
      {error && (
        <span className="field-error" role="alert">
          {textOf(error)}
        </span>
      )}
    </>
  )
}
