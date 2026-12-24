interface Props {
  /** The site's root, relative to the page. */
  root: './' | '../'
}

/** The site's name, at the upper left of every page: it goes back to the home page. */
export function SiteTitle({ root }: Props) {
  return (
    <a className="site-title" href={root} title="Home page">
      WebCPS
    </a>
  )
}
