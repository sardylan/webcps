import { globSync, readFileSync } from 'node:fs'
import i18next from 'i18next'
import { beforeAll, describe, expect, it } from 'vitest'
import { DEVICES } from './devices'
import { chooseLanguage, deviceText, isLanguage, LANGUAGES, setLanguage, startLanguage } from './i18n'

describe('chooseLanguage', () => {
  it('takes the language the user picked first', () => {
    expect(chooseLanguage('en', ['it-IT'])).toBe('en')
    expect(chooseLanguage('xx', ['it-IT'])).toBe('it')
  })

  it("then the first of the browser's languages that the site has, else English", () => {
    expect(chooseLanguage(null, ['xx-XX', 'it-CH', 'en-US'])).toBe('it')
    expect(chooseLanguage(null, ['en-GB', 'it'])).toBe('en')
    expect(chooseLanguage(null, ['xx', 'toString'])).toBe('en')
    expect(chooseLanguage(null, [])).toBe('en')
  })
})

/** The texts of a file by their whole key. */
const textsOf = (file: string): Map<string, string> => {
  const flat = (value: unknown, key: string): [string, string][] =>
    typeof value === 'string'
      ? [[key, value]]
      : Object.entries(value as object).flatMap(([k, v]) => flat(v, key ? `${key}.${k}` : k))
  return new Map(flat(JSON.parse(readFileSync(file, 'utf8')), ''))
}

/** The placeholders and tags of a text, which its translation must keep. */
const marks = (text = ''): string[] => (text.match(/\{\{.*?\}\}|<.*?>/g) ?? []).sort()

const files = globSync('src/**/locales/*.json')

describe('locales', () => {
  it('has files only for known languages, each beside an English one', () => {
    for (const file of files) {
      const [, folder = '', language] = /^(.*\/)(.+)\.json$/.exec(file) ?? []
      expect(isLanguage(language), file).toBe(true)
      expect(files).toContain(`${folder}en.json`)
    }
  })

  it.each(files.filter((f) => !f.endsWith('/en.json')))('%s translates only texts that exist, with their placeholders', (file) => {
    const english = textsOf(file.replace(/[^/]+$/, 'en.json'))
    const translated = textsOf(file)
    for (const [key, text] of translated) {
      expect(english.has(key), key).toBe(true)
      expect(marks(text), key).toEqual(marks(english.get(key)))
    }
    const missing = [...english.keys()].filter((key) => !translated.get(key))
    if (missing.length > 0) console.info(`${file} lacks: ${missing.join(', ')}`)
  })
})

describe('the page', () => {
  beforeAll(async () => {
    await startLanguage('it')
    // Made-up texts, so that the tests do not depend on what is translated.
    i18next.addResource('en', 'common', 'both', 'my {{brand}} radio')
    i18next.addResource('it', 'common', 'both', 'la mia radio {{brand}}')
    i18next.addResource('en', 'common', 'onlyEnglish', 'only in English')
  })
  const text = (key: string) => i18next.t(key as never, { brand: 'ACME' })

  it('uses the language, and English for a text it lacks', () => {
    expect(text('both')).toBe('la mia radio ACME')
    expect(text('onlyEnglish')).toBe('only in English')
  })

  it('loads each language from its file, and changes it also where nothing can be stored', async () => {
    expect(i18next.hasResourceBundle('it', 'common')).toBe(true)
    expect(i18next.getResource('it', 'common', 'language')).toBe('Lingua')
    await setLanguage('en')
    expect(text('both')).toBe('my ACME radio')
    await setLanguage('it')
    expect(text('both')).toBe('la mia radio ACME')
  })

  it('describes every radio in every language', async () => {
    for (const language of Object.keys(LANGUAGES).filter(isLanguage)) {
      await setLanguage(language)
      for (const device of DEVICES) {
        expect(deviceText(device, 'kind')).not.toContain(device.id)
        expect(deviceText(device, 'summary')).not.toContain(`${device.id}.`)
      }
    }
  })
})
