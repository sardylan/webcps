// The languages of the site (react-i18next). The texts are in the locales/ folders, one file per
// language: the shared ones in src/locales (namespace "common"), a brand's in src/<brand>/locales
// (namespace <brand>), a radio's in src/<brand>/<radio>/locales (namespace <brand>/<radio>, on its own
// page only). English is built into the page and stands in for any text a language lacks; the other
// languages are loaded only when used.

import i18next, { type BackendModule, type ResourceKey } from 'i18next'
import { initReactI18next } from 'react-i18next'
import type { Label, Message } from './codec/result'
import type { Device } from './devices'

/** Each language by its own name, as the user picks it. */
export const LANGUAGES = { en: 'English', it: 'Italiano' } as const
export type Language = keyof typeof LANGUAGES

export const LANGUAGE_KEY = 'webcps.language.v1'

export const isLanguage = (value: unknown): value is Language => typeof value === 'string' && Object.hasOwn(LANGUAGES, value)

/** The language the user picked, else the first of the browser's that the site has, else English. */
export const chooseLanguage = (stored: string | null, preferred: readonly string[]): Language =>
  [stored, ...preferred.map((tag) => tag.toLowerCase().split('-')[0])].find(isLanguage) ?? 'en'

const storedLanguage = (): string | null => {
  try {
    return window.localStorage.getItem(LANGUAGE_KEY)
  } catch {
    return null
  }
}

const english = import.meta.glob<ResourceKey>(['./locales/en.json', './*/locales/en.json'], { eager: true, import: 'default' })
const others = import.meta.glob<ResourceKey>(['./locales/*.json', './*/locales/*.json', './*/*/locales/*.json', '!**/en.json'], { import: 'default' })

const fileOf = (language: string, namespace: string): string =>
  `./${namespace === 'common' ? '' : `${namespace}/`}locales/${language}.json`
const namespaceOf = (file: string): string => /^\.\/(.+)\/locales\//.exec(file)?.[1] ?? 'common'

const loader: BackendModule = {
  type: 'backend',
  init: () => undefined,
  read: (language, namespace, done) => {
    const load = others[fileOf(language, namespace)]
    if (!load) {
      done(new Error(`no ${language} texts for ${namespace}`), false)
      return
    }
    // A file that cannot be loaded leaves the page in English.
    load().then(
      (texts) => done(null, texts),
      (e: unknown) => done(e instanceof Error ? e : new Error(String(e)), false),
    )
  },
}

/** The English texts of a radio, by namespace: its page builds them in. */
export type RadioTexts = Readonly<Record<string, ResourceKey>>

/** Loads the user's language; the page is drawn after it, so that it does not start in English. */
export const startLanguage = async (
  language = chooseLanguage(storedLanguage(), navigator.languages),
  radio: RadioTexts = {},
): Promise<void> => {
  const builtIn = { ...Object.fromEntries(Object.entries(english).map(([file, texts]) => [namespaceOf(file), texts])), ...radio }
  await i18next
    .use(loader)
    .use(initReactI18next)
    .init({
      lng: language,
      fallbackLng: 'en',
      supportedLngs: Object.keys(LANGUAGES),
      resources: { en: builtIn },
      partialBundledLanguages: true,
      ns: Object.keys(builtIn),
      defaultNS: 'common',
      returnEmptyString: false,
      // React escapes what it draws.
      interpolation: { escapeValue: false },
      react: { useSuspense: false, transKeepBasicHtmlNodesFor: ['strong', 'em', 'code'] },
    })
}

/** Changes the language and remembers it. */
export const setLanguage = async (language: Language): Promise<void> => {
  try {
    window.localStorage.setItem(LANGUAGE_KEY, language)
  } catch {
    // Storage blocked: the language stays for this page only.
  }
  await i18next.changeLanguage(language)
}

/**
 * The text of a key that TypeScript cannot check: a brand's or a radio's, or one given by other code.
 * A test checks those keys. Components that stay on screen when the language changes use useTranslation.
 */
export const tr = (key: string, values: Message['values'] = {}): string =>
  String(
    i18next.t(
      key as never,
      Object.fromEntries(Object.entries(values).map(([name, value]) => [name, typeof value === 'object' ? textOf(value) : value])) as never,
    ),
  )

export const textOf = (label: Label): string => (typeof label === 'string' ? label : tr(label.key, label.values))

/** A text about a radio, from its brand's files. A test checks that every radio has them. */
export const deviceText = (device: Device, text: 'kind' | 'summary'): string => tr(`${device.brand.id}:${device.id}.${text}`)
