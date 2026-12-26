// The page of the GD-88's startup image (radioddity/gd88-startup.html).

import { mount } from '../../mount'
import en from './locales/en.json'
import { StartupImagePage } from './ui/StartupImagePage'

void mount(<StartupImagePage />, { 'radioddity/gd88': en })
