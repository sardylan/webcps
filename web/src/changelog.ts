// The versions listed in CHANGELOG.md, for the window opened from the footer. vite.config.ts builds
// the last ones into the page.

export interface Release {
  version: string
  date: string
  /** Such as "Added", with its changes. */
  parts: { title: string; changes: string[] }[]
}

/** The newest `count` released versions; what is not released yet is left out. */
export const lastReleases = (markdown: string, count: number): Release[] =>
  markdown
    .split(/^## /m)
    .slice(1)
    .flatMap((section) => {
      const [, version, date] = /^\[(\d[^\]]*)\] - (\d{4}-\d{2}-\d{2})\s*$/m.exec(section.split('\n', 1)[0] ?? '') ?? []
      if (version === undefined || date === undefined) {
        return []
      }
      const parts = section
        .split(/^### /m)
        .slice(1)
        .map((part) => {
          const [title = '', ...changes] = part.split(/\n+- /)
          return { title: title.trim(), changes: changes.map((change) => change.trim().replace(/\s+/g, ' ')) }
        })
      return [{ version, date, parts }]
    })
    .slice(0, count)
