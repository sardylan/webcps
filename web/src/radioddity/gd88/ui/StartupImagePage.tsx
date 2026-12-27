import type { CableGuide } from '../../../ui/model'
import { PicturePage, type PictureModel } from '../../../ui/PicturePage'
import { GD88 } from '../../devices'
import { pixelsOf, readStartupImage, SPACE, withPixels } from '../codec/startupImage'
import { readStartupImage as readFromRadio, writeStartupImage } from '../serial/radio'

const GUIDE: CableGuide = {
  windowsDriver: 'radioddity:windowsDriver',
  connect: 'radioddity/gd88:guide.connect',
  prepare: 'radioddity/gd88:guide.prepare',
  startRead: 'radioddity/gd88:guide.startRead',
}

const WRITE_GUIDE: CableGuide = {
  ...GUIDE,
  prepare: 'radioddity/gd88:startup.prepareWrite',
  startWrite: 'radioddity/gd88:startup.startWrite',
  writeWarning: 'radioddity/gd88:startup.writeWarning',
}

const model: PictureModel = {
  device: GD88,
  fileName: 'GD88-startup-image.png',
  heading: 'radioddity/gd88:startup.heading',
  about: 'radioddity/gd88:startup.about',
  readTitle: 'radioddity/gd88:startup.readTitle',
  writeTitle: 'radioddity/gd88:startup.writeTitle',
  guide: GUIDE,
  writeGuide: WRITE_GUIDE,
  space: SPACE,
  read: readFromRadio,
  decode: readStartupImage,
  pixelsOf,
  withPixels,
  write: writeStartupImage,
}

/** The page of the startup image of the GD-88. */
export const StartupImagePage = () => <PicturePage model={model} />
