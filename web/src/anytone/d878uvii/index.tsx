// The page of the AnyTone AT-D878UVII Plus (anytone/d878uvii.html).

import { DevicePage } from '../../ui/DevicePage'
import { d878uvii } from './ui/model'
import en from './locales/en.json'
import { mount } from '../../mount'

void mount(<DevicePage model={d878uvii} />, { 'anytone/d878uvii': en })
