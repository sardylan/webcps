import type { MouseEventHandler } from 'react'

interface Props {
  /** The site's root, relative to the page. */
  root: './' | '../'
  onClick?: MouseEventHandler<HTMLAnchorElement>
}

/** The site's name, at the upper left of every page: it goes back to the home page. */
export function SiteTitle({ root, onClick }: Props) {
  return (
    <a className="site-title" href={root} title="Home page" onClick={onClick}>
      WebCPS
    </a>
  )
}
