// The page of the Yaesu FTM-100D (yaesu/ftm100d.html).

import { DevicePage } from '../../ui/DevicePage'
import { ftm100d } from './ui/model'
import en from './locales/en.json'
import { mount } from '../../mount'

void mount(<DevicePage model={ftm100d} />, { 'yaesu/ftm100d': en })
