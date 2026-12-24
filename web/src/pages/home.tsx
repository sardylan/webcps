// The list of radios: all of them (index.html), or those of the brand named in the HTML file's
// data-brand (yaesu.html).

import { brandById } from '../devices'
import { Home } from '../ui/Home'
import { mount } from './mount'

mount(({ brand }) => <Home brand={brandById(brand) ?? null} />)
