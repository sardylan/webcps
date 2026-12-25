import { StrictMode, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import './ui/app.css'

/** Draws a page in the #root element of its HTML file. */
export const mount = (page: ReactNode): void => {
  const root = document.getElementById('root')
  if (root) {
    createRoot(root).render(<StrictMode>{page}</StrictMode>)
  }
}
