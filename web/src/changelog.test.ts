import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import pkg from '../package.json'
import { lastReleases } from './changelog'

describe('lastReleases', () => {
  it('reads the released versions, newest first, with changes over several lines', () => {
    const text = `# Changelog

## [Unreleased]

### Added

- Not yet.

## [1.1.0] - 2026-02-03

### Added

- One change
  on two lines.
- Another.

### Fixed

- A fix.

## [1.0.0] - 2026-01-02

### Added

- First.
`
    expect(lastReleases(text, 5)).toEqual([
      {
        version: '1.1.0',
        date: '2026-02-03',
        parts: [
          { title: 'Added', changes: ['One change on two lines.', 'Another.'] },
          { title: 'Fixed', changes: ['A fix.'] },
        ],
      },
      { version: '1.0.0', date: '2026-01-02', parts: [{ title: 'Added', changes: ['First.'] }] },
    ])
    expect(lastReleases(text, 1).map((r) => r.version)).toEqual(['1.1.0'])
  })
})

describe('CHANGELOG.md', () => {
  const text = readFileSync('../CHANGELOG.md', 'utf8')
  const releases = lastReleases(text, Infinity)

  it('starts with the version of the site', () => {
    expect(releases[0]?.version).toBe(pkg.version)
  })

  it('has every version in the expected form, with its changes', () => {
    expect(releases).toHaveLength([...text.matchAll(/^## (?!\[Unreleased\]$)/gm)].length)
    for (const { version, parts } of releases) {
      expect(parts.flatMap((part) => part.changes).length, version).toBeGreaterThan(0)
    }
  })
})
