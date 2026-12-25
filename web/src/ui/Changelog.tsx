import { useEffect, useRef } from 'react'
import { useTranslation } from 'react-i18next'

/** What changed in the last versions, from CHANGELOG.md, which is in English only. */
export function Changelog({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation()
  const dialog = useRef<HTMLDialogElement>(null)

  useEffect(() => {
    dialog.current?.showModal()
  }, [])

  return (
    <dialog ref={dialog} className="editor changelog" onClose={onClose} aria-labelledby="changelog-title">
      <form method="dialog">
        <header>
          <h2 id="changelog-title">{t('changelog.title')}</h2>
        </header>
        {/* Focused first, so that the window opens at the newest version and the arrow keys scroll it. */}
        <div className="versions" lang="en" role="region" aria-labelledby="changelog-title" tabIndex={0}>
          {__CHANGELOG__.map(({ version, date, parts }) => (
            <section key={version}>
              <h3>
                {version} <time dateTime={date}>{date}</time>
              </h3>
              {parts.map(({ title, changes }) => (
                <div key={title}>
                  <h4>{title}</h4>
                  <ul>
                    {changes.map((change) => (
                      <li key={change}>{change}</li>
                    ))}
                  </ul>
                </div>
              ))}
            </section>
          ))}
        </div>
        <footer>
          <button type="submit" className="primary">
            {t('changelog.close')}
          </button>
        </footer>
      </form>
    </dialog>
  )
}
