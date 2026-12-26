import { useEffect, useMemo, useRef, useState } from 'react'
import { message } from '../../../codec/result'
import { tr } from '../../../i18n'
import { browserSerialSupport } from '../../../serial/support'
import { ConfirmDialog } from '../../../ui/ConfirmDialog'
import { downloadFile } from '../../../ui/download'
import type { CableGuide } from '../../../ui/model'
import { RadioDialog, type RadioDirection } from '../../../ui/RadioDialog'
import { pixelsOf, readStartupImage, SPACE, withPixels, type StartupImage } from '../codec/startupImage'
import { readStartupImage as readFromRadio, writeStartupImage } from '../serial/radio'
import { PartPage, type PartNotice } from './PartPage'

const FILE_NAME = 'GD88-startup-image.png'

const GUIDE: CableGuide = {
  windowsDriver: 'radioddity:windowsDriver',
  connect: 'radioddity/gd88:guide.connect',
  prepare: 'radioddity/gd88:guide.prepare',
  startRead: 'radioddity/gd88:guide.startRead',
  startWrite: 'radioddity/gd88:startup.startWrite',
  writeWarning: 'radioddity/gd88:startup.writeWarning',
}

/** The pixels of a picture file, made to fit whole in the size of the radio's picture. */
const pixelsOfFile = async (file: File, width: number, height: number): Promise<Uint8ClampedArray> => {
  const picture = await createImageBitmap(file)
  const context = Object.assign(document.createElement('canvas'), { width, height }).getContext('2d')
  if (!context) {
    throw new Error('no canvas')
  }
  context.fillStyle = 'white'
  context.fillRect(0, 0, width, height)
  // The rest takes the colour of the first pixel, as around the picture in the radio.
  context.drawImage(picture, 0, 0, 1, 1, 0, 0, width, height)
  const scale = Math.min(width / picture.width, height / picture.height)
  const [w, h] = [Math.max(1, Math.round(picture.width * scale)), Math.max(1, Math.round(picture.height * scale))]
  context.imageSmoothingQuality = 'high'
  context.drawImage(picture, Math.floor((width - w) / 2), Math.floor((height - h) / 2), w, h)
  return context.getImageData(0, 0, width, height).data
}

/** The page of the startup image: read from the radio, replaced with a picture file, and written or saved. */
export function StartupImagePage() {
  const [image, setImage] = useState<StartupImage | null>(null)
  /** The picture is neither in a file nor in the radio. */
  const [unsaved, setUnsaved] = useState(false)
  const [radio, setRadio] = useState<RadioDirection | null>(null)
  const [asking, setAsking] = useState(false)
  const [notice, setNotice] = useState<PartNotice | null>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const serial = useMemo(() => browserSerialSupport(), [])

  useEffect(() => {
    if (image) {
      canvas.current?.getContext('2d')?.putImageData(new ImageData(pixelsOf(image), image.width, image.height), 0, 0)
    }
  }, [image])

  const importFile = async (file: File) => {
    if (!image) {
      setNotice({ error: true, text: message('radioddity/gd88:startup.readFirst') })
      return
    }
    try {
      setImage(withPixels(image, await pixelsOfFile(file, image.width, image.height)))
      setUnsaved(true)
      setNotice(null)
    } catch {
      setNotice({ error: true, text: message('radioddity/gd88:startup.notPicture', { file: file.name }) })
    }
  }
  const exportFile = () =>
    canvas.current?.toBlob((blob) => {
      void blob?.arrayBuffer().then((bytes) => {
        downloadFile(FILE_NAME, new Uint8Array(bytes))
        setUnsaved(false)
      })
    })

  return (
    <PartPage
      heading={tr('radioddity/gd88:startup.heading')}
      busy={unsaved || radio !== null}
      notice={notice}
      serial={serial}
      file={{
        accept: 'image/*',
        import: tr('radioddity/gd88:startup.import'),
        importTitle: tr(image ? 'radioddity/gd88:startup.importTitle' : 'radioddity/gd88:startup.readFirst'),
        onImport: (file) => void importFile(file),
        export: tr('radioddity/gd88:startup.export'),
        exportTitle: tr('radioddity/gd88:startup.exportTitle'),
        onExport: image && exportFile,
      }}
      readTitle={tr('radioddity/gd88:startup.readTitle')}
      onRead={() => (unsaved ? setAsking(true) : setRadio('read'))}
      writeTitle={tr(image ? 'radioddity/gd88:startup.writeTitle' : 'radioddity/gd88:startup.readFirst')}
      onWrite={image && (() => setRadio('write'))}
    >
      <main>
        <p>{tr('radioddity/gd88:startup.about')}</p>
        {!serial.available && (
          <p className="muted" title={serial.hint && tr(serial.hint)}>
            {tr(serial.reason)}
          </p>
        )}
        {image && (
          <figure className="startup-image">
            <canvas
              ref={canvas}
              width={image.width}
              height={image.height}
              role="img"
              aria-label={tr('radioddity/gd88:startup.heading')}
            />
            <figcaption className="count-line">
              {tr('radioddity/gd88:startup.size', { width: image.width, height: image.height })}
              {unsaved && ` · ${tr('radioddity/gd88:startup.unsaved')}`}
            </figcaption>
          </figure>
        )}
      </main>

      {radio === 'read' && (
        <RadioDialog
          direction="read"
          transfer={{ guide: GUIDE, transferSize: SPACE, read: readFromRadio, write: () => Promise.reject(new Error('not writing')) }}
          onRead={(bytes) => {
            const result = readStartupImage(bytes)
            if (result.ok) {
              setImage(result.value)
              setUnsaved(false)
            }
            setNotice(result.ok ? { error: false, text: message('radioddity/gd88:startup.read') } : { error: true, text: result.error })
            setRadio(null)
          }}
          onClose={() => setRadio(null)}
        />
      )}
      {radio === 'write' && image && (
        <RadioDialog
          direction="write"
          transfer={{
            guide: GUIDE,
            transferSize: image.bytes.length,
            read: () => Promise.reject(new Error('not reading')),
            write: (port, options) => writeStartupImage(port, image.bytes, options),
          }}
          onWritten={() => {
            setUnsaved(false)
            setNotice({ error: false, text: message('radioddity/gd88:startup.written') })
            setRadio(null)
          }}
          onClose={() => setRadio(null)}
        />
      )}
      {asking && (
        <ConfirmDialog
          title={tr('discard.title')}
          confirm={tr('discard.discard')}
          cancel={tr('discard.keep')}
          onConfirm={() => {
            setAsking(false)
            setRadio('read')
          }}
          onCancel={() => setAsking(false)}
        >
          <p>{tr('radioddity/gd88:startup.leave')}</p>
        </ConfirmDialog>
      )}
    </PartPage>
  )
}
