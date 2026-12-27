// The page of the GD-88's list of radio IDs (radioddity/gd88-ids.html).

import { mount } from '../../mount'
import { RadioIdsPage, type RadioIdsModel } from '../../ui/RadioIdsPage'
import { GD88 } from '../devices'
import { decodeRadioIds, ENTRY_LENGTHS, MAX_RADIO_IDS, OLD_MAX_RADIO_IDS } from './codec/radioIds'
import en from './locales/en.json'
import { readRadioIds, writeRadioIds } from './serial/radio'
import { LIST_SPACE } from './serial/radioIds'

const model: RadioIdsModel = {
  device: GD88,
  fileName: 'GD88-radio-ids.csv',
  heading: 'radioddity/gd88:ids.heading',
  about: 'radioddity/gd88:ids.about',
  slow: 'radioddity/gd88:ids.slow',
  guide: {
    windowsDriver: 'radioddity:windowsDriver',
    connect: 'radioddity/gd88:guide.connect',
    prepare: 'radioddity/gd88:guide.prepare',
    startRead: 'radioddity/gd88:ids.startRead',
    startWrite: 'radioddity/gd88:ids.startWrite',
    writeWarning: 'radioddity/gd88:ids.writeWarning',
  },
  max: MAX_RADIO_IDS,
  oldMax: OLD_MAX_RADIO_IDS,
  listSpace: LIST_SPACE,
  read: readRadioIds,
  decode: decodeRadioIds,
  writing: { lengths: ENTRY_LENGTHS, write: writeRadioIds },
}

void mount(<RadioIdsPage model={model} />, { 'radioddity/gd88': en })
