import { useState, type KeyboardEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { suggestions } from './searching'

interface Props {
  /** The user confirmed a search with Enter or a suggestion, or cleared it (empty). */
  onSearch: (query: string) => void
}

const optionId = (index: number) => `radio-suggestion-${index}`

/** The search bar of the home page, with suggestions while typing. */
export function RadioSearch({ onSearch }: Props) {
  const { t } = useTranslation()
  const [query, setQuery] = useState('')
  const [open, setOpen] = useState(false)
  /** The suggestion picked with the arrow keys; -1 for none. */
  const [active, setActive] = useState(-1)
  const options = open ? suggestions(query) : []

  const close = () => {
    setOpen(false)
    setActive(-1)
  }

  const search = (text: string) => {
    setQuery(text)
    close()
    onSearch(text)
  }

  const change = (text: string) => {
    setQuery(text)
    setOpen(true)
    setActive(-1)
    if (text === '') onSearch('')
  }

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault()
      setOpen(true)
      const count = suggestions(query).length
      if (count === 0) return
      if (e.key === 'ArrowDown') setActive((active + 1) % count)
      else setActive(active <= 0 ? count - 1 : active - 1)
    } else if (e.key === 'Escape' && options.length > 0) {
      // The first Escape only closes the list; the browser's own clears the field.
      e.preventDefault()
      close()
    }
  }

  return (
    <form
      className="radio-search"
      role="search"
      onSubmit={(e) => {
        e.preventDefault()
        search(options[active] ?? query)
      }}
    >
      <input
        type="search"
        role="combobox"
        aria-label={t('search.label')}
        aria-autocomplete="list"
        aria-expanded={options.length > 0}
        aria-controls="radio-suggestions"
        aria-activedescendant={active >= 0 ? optionId(active) : undefined}
        autoComplete="off"
        placeholder={t('search.label')}
        value={query}
        onChange={(e) => change(e.target.value)}
        onKeyDown={onKeyDown}
        onBlur={close}
      />
      <ul id="radio-suggestions" role="listbox" aria-label={t('search.suggestions')} hidden={options.length === 0}>
        {options.map((option, i) => (
          <li
            key={option}
            id={optionId(i)}
            role="option"
            aria-selected={i === active}
            // Keeps the focus in the field, whose blur would close the list before the click.
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => search(option)}
          >
            {option}
          </li>
        ))}
      </ul>
    </form>
  )
}
