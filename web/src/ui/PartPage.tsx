import { useEffect, type ReactNode } from 'react'
import type { Message } from '../codec/result'
import type { Device } from '../devices'
import { textOf, tr } from '../i18n'
import type { SerialSupport } from '../serial/support'
import { OpenFileIcon, ReadRadioIcon, SaveFileIcon, WriteRadioIcon } from './icons'
import { LanguageSwitch } from './LanguageSwitch'
import { SiteFooter } from './SiteFooter'
import { BetaTag } from './BetaTag'
import { SiteTitle } from './SiteTitle'

export interface PartNotice {
  error: boolean
  text: Message
}

interface Props {
  /** The radio whose editor this page is beside. */
  device: Device
  heading: string
  /** Leaving the page would lose something, or stop a transfer. */
  busy: boolean
  notice: PartNotice | null
  serial: SerialSupport
  file: {
    accept: string
    import: string
    importTitle: string
    onImport: (file: File) => void
    /** Another way to get one, beside the import. */
    more?: ReactNode
    export: string
    exportTitle: string
    /** Null while there is nothing to export. */
    onExport: (() => void) | null
  }
  readTitle: string
  onRead: () => void
  writeTitle: string
  /** Null while there is nothing to write; missing while the page cannot write to this radio. */
  onWrite?: (() => void) | null
  children: ReactNode
}

/** The page of a part of the radio's memory that is not in its image, read and written on its own. */
export function PartPage({ device, heading, busy, notice, serial, file, readTitle, onRead, writeTitle, onWrite, children }: Props) {
  useEffect(() => {
    document.title = `${heading} · WebCPS`
  }, [heading])

  useEffect(() => {
    if (!busy) {
      return undefined
    }
    const warn = (e: BeforeUnloadEvent) => e.preventDefault()
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [busy])

  return (
    <div className="app">
      <header className="topbar">
        <div className="title">
          <SiteTitle root="../" />
          <a className="button" href={device.id} title={tr('editor.backToEditor', { radio: device.name })}>
            ← {tr('editor.heading', { radio: device.name })}
          </a>
          <h1>
            {heading} <BetaTag device={device} />
          </h1>
        </div>
        <div className="actions">
          <div className="group" role="group" aria-label={tr('editor.fileGroup')}>
            <span className="group-label">{tr('editor.file')}</span>
            <label className="button" title={file.importTitle}>
              <OpenFileIcon />
              {file.import}
              <input
                type="file"
                accept={file.accept}
                hidden
                onChange={(e) => {
                  const chosen = e.target.files?.[0]
                  e.target.value = ''
                  if (chosen) {
                    file.onImport(chosen)
                  }
                }}
              />
            </label>
            {file.more}
            <button type="button" className="primary" disabled={!file.onExport} title={file.exportTitle} onClick={() => file.onExport?.()}>
              <SaveFileIcon />
              {file.export}
            </button>
          </div>
          {serial.available && (
            <div className="group" role="group" aria-label={tr('editor.radioGroup')}>
              <span className="group-label">{tr('editor.radio')}</span>
              <button type="button" title={readTitle} onClick={onRead}>
                <ReadRadioIcon />
                {tr('editor.read')}
              </button>
              {onWrite !== undefined && (
                <button type="button" disabled={!onWrite} title={writeTitle} onClick={() => onWrite?.()}>
                  <WriteRadioIcon />
                  {tr('editor.write')}
                </button>
              )}
            </div>
          )}
        </div>
        <LanguageSwitch />
      </header>

      {notice && (
        <p className={`notice ${notice.error ? 'error' : 'info'}`} role={notice.error ? 'alert' : 'status'}>
          {textOf(notice.text)}
        </p>
      )}
      {children}
      <SiteFooter />
    </div>
  )
}
