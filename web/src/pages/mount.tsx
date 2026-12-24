import { StrictMode, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import '../ui/app.css'

/** Draws a page in the #root element of its HTML file, which may carry data for it. */
export const mount = (page: (data: DOMStringMap) => ReactNode): void => {
  const root = document.getElementById('root')
  if (root) {
    createRoot(root).render(<StrictMode>{page(root.dataset)}</StrictMode>)
  }
}
