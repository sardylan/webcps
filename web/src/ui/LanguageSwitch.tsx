import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { isLanguage, LANGUAGES, setLanguage, type Language } from '../i18n'

/** Drawn here, because Windows shows letters in place of flag emoji. All are 60 by 40. */
const FLAGS: Record<Language, ReactNode> = {
  en: (
    <>
      <path fill="#012169" d="M0 0h60v40H0z" />
      <path stroke="#fff" strokeWidth="8" d="m0 0 60 40M60 0 0 40" />
      <path stroke="#c8102e" strokeWidth="3" d="m0 0 60 40M60 0 0 40" />
      <path stroke="#fff" strokeWidth="13" d="M30 0v40M0 20h60" />
      <path stroke="#c8102e" strokeWidth="8" d="M30 0v40M0 20h60" />
    </>
  ),
  it: (
    <>
      <path fill="#fff" d="M0 0h60v40H0z" />
      <path fill="#008c45" d="M0 0h20v40H0z" />
      <path fill="#cd212a" d="M40 0h20v40H40z" />
    </>
  ),
}

const Flag = ({ language }: { language: Language }) => (
  <svg viewBox="0 0 60 40" aria-hidden="true">
    {FLAGS[language]}
  </svg>
)

/**
 * The menu of languages. Changes the language of the page at once, keeping what is open. Not a
 * <select>, whose options cannot hold a drawing in every browser.
 */
export function LanguageSwitch() {
  const { t, i18n } = useTranslation()
  const [open, setOpen] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  const toggle = useRef<HTMLButtonElement>(null)
  const current = isLanguage(i18n.language) ? i18n.language : 'en'

  useEffect(() => {
    if (!open) {
      return
    }
    const closeOutside = (e: PointerEvent) => {
      if (e.target instanceof Node && !root.current?.contains(e.target)) {
        setOpen(false)
      }
    }
    document.addEventListener('pointerdown', closeOutside)
    return () => document.removeEventListener('pointerdown', closeOutside)
  }, [open])

  const close = () => {
    setOpen(false)
    toggle.current?.focus()
  }

  return (
    <div
      ref={root}
      className="languages"
      onKeyDown={(e) => {
        if (open && e.key === 'Escape') {
          close()
        }
      }}
      onBlur={(e) => {
        // Safari gives no focus to a clicked button: without a new focus, the click decides.
        if (e.relatedTarget && !e.currentTarget.contains(e.relatedTarget)) {
          setOpen(false)
        }
      }}
    >
      <button
        ref={toggle}
        type="button"
        aria-expanded={open}
        aria-label={`${t('language')}: ${LANGUAGES[current]}`}
        onClick={() => setOpen(!open)}
      >
        <Flag language={current} />
        {LANGUAGES[current]}
        <span aria-hidden="true">▾</span>
      </button>
      {open && (
        <ul>
          {Object.keys(LANGUAGES)
            .filter(isLanguage)
            .map((id) => (
              <li key={id}>
                <button
                  type="button"
                  lang={id}
                  aria-current={id === current}
                  onClick={() => {
                    void setLanguage(id)
                    close()
                  }}
                >
                  <Flag language={id} />
                  {LANGUAGES[id]}
                </button>
              </li>
            ))}
        </ul>
      )}
    </div>
  )
}
