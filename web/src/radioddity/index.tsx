// The Radioddity page (radioddity.html): the home page with the brand selected.

import { mount } from '../mount'
import { Home } from '../ui/Home'
import { RADIODDITY } from './devices'

void mount(<Home initialBrand={RADIODDITY} />)
