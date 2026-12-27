// The page of the AT-D878UVII Plus's list of radio IDs (anytone/d878uvii-ids.html).

import { mount } from '../../mount'
import { RadioIdsPage, type RadioIdsModel } from '../../ui/RadioIdsPage'
import { D878UVII } from '../devices'
import { decodeRadioIds, MAX_RADIO_IDS } from './codec/radioIds'
import en from './locales/en.json'
import { readRadioIds } from './serial/radio'
import { LIST_SPACE } from './serial/radioIds'

const model: RadioIdsModel = {
  device: D878UVII,
  fileName: 'D878UVII-radio-ids.csv',
  heading: 'anytone/d878uvii:ids.heading',
  about: 'anytone/d878uvii:ids.about',
  slow: 'anytone/d878uvii:ids.slow',
  guide: {
    windowsDriver: 'anytone:windowsDriver',
    connect: 'anytone/d878uvii:guide.connect',
    prepare: 'anytone/d878uvii:guide.prepare',
    startRead: 'anytone/d878uvii:ids.startRead',
    readNote: 'anytone/d878uvii:guide.readNote',
  },
  max: MAX_RADIO_IDS,
  listSpace: LIST_SPACE,
  read: readRadioIds,
  decode: decodeRadioIds,
}

void mount(<RadioIdsPage model={model} />, { 'anytone/d878uvii': en })
