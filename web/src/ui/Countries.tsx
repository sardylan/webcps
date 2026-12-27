import { useState } from 'react'
import { tr } from '../i18n'

interface Props {
  /** With the number of their entries. */
  countries: readonly [country: string, count: number][]
  chosen: ReadonlySet<string>
  onChange: (chosen: ReadonlySet<string>) => void
}

/** Chooses several countries of a list of radio IDs. The ones that the search hides stay chosen. */
export function Countries({ countries, chosen, onChange }: Props) {
  const [search, setSearch] = useState('')
  const text = search.trim().toLowerCase()

  return (
    <>
      <input
        type="search"
        value={search}
        placeholder={tr('ids.countrySearch')}
        aria-label={tr('ids.countrySearch')}
        onChange={(e) => setSearch(e.target.value)}
        // Enter would confirm the dialog around it.
        onKeyDown={(e) => e.key === 'Enter' && e.preventDefault()}
      />
      <div className="countries">
        {countries
          .filter(([country]) => (country || tr('ids.noCountry')).toLowerCase().includes(text))
          .map(([country, count]) => (
            <label key={country}>
              <input
                type="checkbox"
                checked={chosen.has(country)}
                onChange={(e) => {
                  const next = new Set(chosen)
                  if (e.target.checked) {
                    next.add(country)
                  } else {
                    next.delete(country)
                  }
                  onChange(next)
                }}
              />
              {country || tr('ids.noCountry')} <span className="muted">{tr('ids.number', { count })}</span>
            </label>
          ))}
      </div>
    </>
  )
}
