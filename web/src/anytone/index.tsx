// The AnyTone page (anytone.html): the home page with the brand selected.

import { mount } from '../mount'
import { Home } from '../ui/Home'
import { ANYTONE } from './devices'

void mount(<Home initialBrand={ANYTONE} />)
