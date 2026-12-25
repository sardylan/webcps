// The page of the Yaesu FT-70D (yaesu/ft70d.html).

import { DevicePage } from '../../ui/DevicePage'
import { ft70d } from './ui/model'
import en from './locales/en.json'
import { mount } from '../../mount'

void mount(<DevicePage model={ft70d} />, { 'yaesu/ft70d': en })
