// The page of the Radioddity GD-88 (radioddity/gd88.html).

import { DevicePage } from '../../ui/DevicePage'
import { gd88 } from './ui/model'
import en from './locales/en.json'
import { mount } from '../../mount'

void mount(<DevicePage model={gd88} />, { 'radioddity/gd88': en })
