// The texts in the code: each is a key that the English file has, and none is written in the code.

import { globSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import type { MenuSetting } from './codec/menu'
import { DEVICES } from './devices'

/** Every English text by its key as the code writes it: with its namespace, unless it is shared. */
const keys = new Set(
  globSync('src/**/locales/en.json').flatMap((file) => {
    const namespace = file.slice('src/'.length, -'/locales/en.json'.length)
    const flat = (value: object, prefix: string): string[] =>
      Object.entries(value).flatMap(([k, v]) => (typeof v === 'string' ? [prefix + k] : flat(v as object, `${prefix}${k}.`)))
    return flat(JSON.parse(readFileSync(file, 'utf8')) as object, file === 'src/locales/en.json' ? '' : `${namespace}:`)
  }),
)
/** A counted text is asked for without its plural form. */
const asked = (key: string): string => key.replace(/_(one|other)$/, '')
const known = new Set([...keys].map(asked))
const sections = new Set([...known].map((key) => key.replace(/\..*/, '')))

const sources = globSync('src/**/*.{ts,tsx}').filter((file) => !/\.test(-helper)?\.|\.d\.ts$/.test(file))
const withoutComments = (code: string): string => code.replace(/\/\*[\s\S]*?\*\/|(?<=^|\s)\/\/.*$/gm, '')

/** The keys written in the code; a `${…}` in one stands for any word. */
const written = sources.flatMap((file) =>
  [...withoutComments(readFileSync(file, 'utf8')).matchAll(/(['"`])(?!\$)((?:[\w/-]+:)?(?:[\w.-]|\$\{[^}]*\})+)\1/g)]
    .map((found) => found[2] ?? '')
    .filter((key) => key.includes(':') || known.has(key) || (key.includes('.') && sections.has(key.replace(/\..*/, ''))))
    .map((key) => ({ file, key, pattern: new RegExp(`^${key.replace(/\$\{[^}]*\}|[.]/g, (part) => (part === '.' ? '\\.' : '[\\w-]+'))}$`) })),
)

const menus = Object.values(import.meta.glob<Record<string, unknown>>(['./*/*/codec/*.ts', '!**/*.test.ts'], { eager: true }))
  .flatMap((module) => (module.MENU_SETTINGS ?? []) as MenuSetting[])

describe('texts', () => {
  it('are all in the English files', () => {
    expect(written.filter(({ pattern }) => ![...known].some((key) => pattern.test(key))).map(({ file, key }) => `${file}: ${key}`)).toEqual([])
    const named = menus.flatMap((m) => [m.group, m.label, ...(m.note === undefined ? [] : [m.note])])
    expect(named.length).toBeGreaterThan(0)
    expect(named.filter((key) => !known.has(key))).toEqual([])
  })

  it('are all used', () => {
    const devices = DEVICES.flatMap((d) => [`${d.brand.id}:${d.id}.kind`, `${d.brand.id}:${d.id}.summary`])
    const used = new Set([...devices, ...menus.flatMap((m) => [m.group, m.label, m.note])])
    // A setting's key made from its id says nothing on whether the setting exists.
    const others = written.filter(({ key }) => !/:(menu|group)\.\$/.test(key))
    expect([...known].filter((key) => !used.has(key) && !others.some(({ pattern }) => pattern.test(key)))).toEqual([])
  })

  it('are not written in the components', () => {
    /** The same in every language. */
    const NAMES = /^(SSID|WebCPS|Hz|10-23 SmartBeaconing|AGPL-3.0-or-later|aprs.fi, OH7LZB)$/
    const left = sources
      .filter((file) => file.endsWith('.tsx'))
      .flatMap((file) => {
        const code = withoutComments(readFileSync(file, 'utf8'))
        const between = [...code.matchAll(/(?<![=>])>([^<>{}();=]*)(?=[<{])/g)]
        const attributes = [...code.matchAll(/\b(?:title|alt|placeholder|aria-label)="([^"]*)"/g)]
        return [...between, ...attributes]
          .map((found) => (found[1] ?? '').trim())
          .filter((text) => /[A-Za-z]{2}/.test(text) && !NAMES.test(text))
          .map((text) => `${file}: ${text}`)
      })
    expect(left).toEqual([])
  })
})
