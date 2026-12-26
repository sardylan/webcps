// The page of the GD-88's list of radio IDs (radioddity/gd88-ids.html).

import { mount } from '../../mount'
import en from './locales/en.json'
import { RadioIdsPage } from './ui/RadioIdsPage'

void mount(<RadioIdsPage />, { 'radioddity/gd88': en })
