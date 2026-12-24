// The page of the Yaesu FT-70D (yaesu/ft70d.html).

import { DevicePage } from '../../ui/DevicePage'
import { ft70d } from '../../ui/ft70d/model'
import { mount } from '../mount'

mount(() => <DevicePage model={ft70d} />)
