import { useMemo, useState } from 'react'
import { tr } from '../../../i18n'
import { PicturePage, type PictureModel } from '../../../ui/PicturePage'
import { D878UVII } from '../../devices'
import { BLANK, PICTURE_LENGTH, PICTURES, pixelsOf, readPicture, withPixels, type PictureId } from '../codec/pictures'
import { readPicture as readFromRadio } from '../serial/radio'

/** The page of the startup image and of the backgrounds of the standby screen, one at a time. */
export function PicturesPage() {
  const [id, setId] = useState<PictureId>('startup')
  const model = useMemo(
    (): PictureModel => ({
      device: D878UVII,
      fileName: `D878UVII-${id}.png`,
      heading: 'anytone/d878uvii:pictures.heading',
      about: 'anytone/d878uvii:pictures.about',
      readTitle: 'anytone/d878uvii:pictures.readTitle',
      guide: {
        windowsDriver: 'anytone:windowsDriver',
        connect: 'anytone/d878uvii:guide.connect',
        prepare: 'anytone/d878uvii:guide.prepare',
        startRead: 'anytone/d878uvii:guide.startRead',
        readNote: 'anytone/d878uvii:guide.readNote',
      },
      space: PICTURE_LENGTH,
      blank: BLANK,
      read: (port, options) => readFromRadio(port, id, options),
      decode: readPicture,
      pixelsOf,
      withPixels,
      chooser: (locked) => (
        <p>
          <label>
            {tr('anytone/d878uvii:pictures.which')}{' '}
            <select value={id} disabled={locked} title={locked ? tr('anytone/d878uvii:pictures.locked') : undefined} onChange={(e) => setId(e.target.value as PictureId)}>
              {Object.keys(PICTURES).map((name) => (
                <option key={name} value={name}>
                  {tr(`anytone/d878uvii:pictures.${name}`)}
                </option>
              ))}
            </select>
          </label>
        </p>
      ),
    }),
    [id],
  )
  return <PicturePage key={id} model={model} />
}
