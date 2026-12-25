// The Yaesu page (yaesu.html): the home page with the brand selected.

import { mount } from '../mount'
import { Home } from '../ui/Home'
import { YAESU } from './devices'

void mount(<Home initialBrand={YAESU} />)
