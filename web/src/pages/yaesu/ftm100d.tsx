// The page of the Yaesu FTM-100D (yaesu/ftm100d.html).

import { DevicePage } from '../../ui/DevicePage'
import { ftm100d } from '../../ui/ftm100d/model'
import { mount } from '../mount'

mount(() => <DevicePage model={ftm100d} />)
