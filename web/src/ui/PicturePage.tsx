import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { message, type Result } from '../codec/result'
import type { Device } from '../devices'
import { tr } from '../i18n'
import type { TransferOptions } from '../serial/port'
import { browserSerialSupport } from '../serial/support'
import { ConfirmDialog } from './ConfirmDialog'
import { downloadFile } from './download'
import type { CableGuide, TextKey } from './model'
import { PartPage, type PartNotice } from './PartPage'
import { RadioDialog, type RadioDirection } from './RadioDialog'

export interface Picture {
  width: number
  height: number
  bytes: Uint8Array
}

/** What a radio tells the page of its startup image. */
export interface PictureModel {
  device: Device
  fileName: string
  /** Keys of the texts of this radio. */
  heading: TextKey
  about: TextKey
  readTitle: TextKey
  guide: CableGuide
  /** When writing needs other steps than reading. */
  writeGuide?: CableGuide
  /** The most bytes that reading asks for. */
  space: number
  /** The picture to start from when none was read; missing when reading tells its size. */
  blank?: Picture
  read: (port: SerialPort, options: TransferOptions) => Promise<Result<Uint8Array>>
  decode: (bytes: Uint8Array) => Result<Picture>
  /** The pixels, 4 bytes each: red, green, blue and opaque; and the same picture with others. */
  pixelsOf: (picture: Picture) => Uint8ClampedArray<ArrayBuffer>
  withPixels: (picture: Picture, pixels: Uint8ClampedArray) => Picture
  /** Missing while the page cannot write to this radio. */
  write?: (port: SerialPort, bytes: Uint8Array, options: TransferOptions) => Promise<Result<void>>
  writeTitle?: TextKey
  /** Chooses among the pictures of a radio that has more; locked while the one shown is not saved. */
  chooser?: (locked: boolean) => ReactNode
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

/** The page of a radio's startup image: read from the radio, replaced with a picture file, and written or saved. */
export function PicturePage({ model }: { model: PictureModel }) {
  const { device, guide, write } = model
  const [image, setImage] = useState<Picture | null>(null)
  /** The picture is neither in a file nor in the radio. */
  const [unsaved, setUnsaved] = useState(false)
  const [radio, setRadio] = useState<RadioDirection | null>(null)
  const [asking, setAsking] = useState(false)
  const [notice, setNotice] = useState<PartNotice | null>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const serial = useMemo(() => browserSerialSupport(), [])

  useEffect(() => {
    if (image) {
      canvas.current?.getContext('2d')?.putImageData(new ImageData(model.pixelsOf(image), image.width, image.height), 0, 0)
    }
  }, [image, model])

  const importFile = async (file: File) => {
    const base = image ?? model.blank
    if (!base) {
      setNotice({ error: true, text: message('picture.readFirst') })
      return
    }
    try {
      setImage(model.withPixels(base, await pixelsOfFile(file, base.width, base.height)))
      setUnsaved(true)
      setNotice(null)
    } catch {
      setNotice({ error: true, text: message('picture.notPicture', { file: file.name }) })
    }
  }
  const exportFile = () =>
    canvas.current?.toBlob((blob) => {
      void blob?.arrayBuffer().then((bytes) => {
        downloadFile(model.fileName, new Uint8Array(bytes))
        setUnsaved(false)
      })
    })

  const canImport = image !== null || model.blank !== undefined

  return (
    <PartPage
      device={device}
      heading={tr(model.heading)}
      busy={unsaved || radio !== null}
      notice={notice}
      serial={serial}
      file={{
        accept: 'image/*',
        import: tr('picture.import'),
        importTitle: tr(canImport ? 'picture.importTitle' : 'picture.readFirst'),
        onImport: (file) => void importFile(file),
        export: tr('picture.export'),
        exportTitle: tr('picture.exportTitle'),
        onExport: image && exportFile,
      }}
      readTitle={tr(model.readTitle)}
      onRead={() => (unsaved ? setAsking(true) : setRadio('read'))}
      writeTitle={tr(image && model.writeTitle ? model.writeTitle : 'picture.readFirst')}
      onWrite={write && image && (() => setRadio('write'))}
    >
      <main>
        <p>{tr(model.about)}</p>
        {model.chooser?.(unsaved)}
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
              aria-label={tr(model.heading)}
            />
            <figcaption className="count-line">
              {tr('picture.size', { width: image.width, height: image.height })}
              {unsaved && ` · ${tr('picture.unsaved')}`}
            </figcaption>
          </figure>
        )}
      </main>

      {radio === 'read' && (
        <RadioDialog
          direction="read"
          transfer={{ guide, transferSize: model.space, read: model.read, write: () => Promise.reject(new Error('not writing')) }}
          onRead={(bytes) => {
            const result = model.decode(bytes)
            if (result.ok) {
              setImage(result.value)
              setUnsaved(false)
            }
            setNotice(result.ok ? { error: false, text: message('picture.read') } : { error: true, text: result.error })
            setRadio(null)
          }}
          onClose={() => setRadio(null)}
        />
      )}
      {radio === 'write' && write && image && (
        <RadioDialog
          direction="write"
          transfer={{
            guide: model.writeGuide ?? guide,
            transferSize: image.bytes.length,
            read: () => Promise.reject(new Error('not reading')),
            write: (port, options) => write(port, image.bytes, options),
          }}
          onWritten={() => {
            setUnsaved(false)
            setNotice({ error: false, text: message('picture.written') })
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
          <p>{tr('picture.leave')}</p>
        </ConfirmDialog>
      )}
    </PartPage>
  )
}
