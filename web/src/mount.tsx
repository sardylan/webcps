import i18next from 'i18next'
import { StrictMode, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import { startLanguage, type RadioTexts } from './i18n'
import './ui/app.css'

/** Draws a page in the #root element of its HTML file, once its language is loaded. A radio's page gives its texts. */
export const mount = async (page: ReactNode, radio?: RadioTexts): Promise<void> => {
  const root = document.getElementById('root')
  if (root) {
    // Screen readers and the browser's translator go by it.
    i18next.on('languageChanged', (language) => {
      document.documentElement.lang = language
    })
    await startLanguage(undefined, radio)
    createRoot(root).render(<StrictMode>{page}</StrictMode>)
  }
}
