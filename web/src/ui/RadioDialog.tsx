import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { message, type Message, type Result } from '../codec/result'
import { textOf, tr } from '../i18n'
import type { TransferOptions } from '../serial/port'
import { portLabel } from '../serial/support'
import type { CableGuide } from './model'
import { Rich } from './Rich'
import { clockText, durationText, timeLeft, type Mark } from './transferTime'

export type RadioDirection = 'read' | 'write'

/** The radio's side of the transfer: its steps and protocol. */
interface Transfer {
  guide: CableGuide
  transferSize: number
  /** The transfer may end well before its size, which is then the most it can take. */
  endsEarly?: boolean
  read: (port: SerialPort, options: TransferOptions) => Promise<Result<Uint8Array>>
  /** Writes the image this dialog was opened for. */
  write: (port: SerialPort, options: TransferOptions) => Promise<Result<void>>
}

type Props = { transfer: Transfer } & (
  | {
      direction: 'read'
      /** Called with the image read from the radio. */
      onRead: (bytes: Uint8Array) => void
      onClose: () => void
    }
  | {
      direction: 'write'
      /** Shown above the steps, besides the guide's warning: why this image may not suit the radio. */
      warning?: string | null
      onWritten: () => void
      onClose: () => void
    }
)

type Phase =
  | { kind: 'idle' }
  /** `start` is when the first bytes came: before, the radio may be waiting for the user. */
  | { kind: 'running'; done: number; total: number; start?: Mark; at?: number }
  | { kind: 'failed'; message: Message }

/** Reads or writes the radio's memory through the cable, guiding the user through each step. */
export function RadioDialog(props: Props) {
  const { direction, onClose, transfer } = props
  const { guide } = transfer
  const { t, i18n } = useTranslation()
  const dialog = useRef<HTMLDialogElement>(null)
  const abort = useRef<AbortController | null>(null)
  const [port, setPort] = useState<SerialPort | null>(null)
  const [phase, setPhase] = useState<Phase>({ kind: 'idle' })
  const running = phase.kind === 'running'
  const reading = direction === 'read'

  useEffect(() => {
    dialog.current?.showModal()
    // A port the user already allowed for this page is chosen again, when it is the only one.
    void navigator.serial
      ?.getPorts()
      .then((ports) => {
        const [only] = ports
        if (ports.length === 1 && only) {
          setPort((current) => current ?? only)
        }
      })
      .catch(() => undefined)
  return () => abort.current?.abort()
  }, [])

  const choosePort = async () => {
    try {
      const chosen = await navigator.serial?.requestPort()
      if (chosen) {
        setPort(chosen)
        setPhase({ kind: 'idle' })
      }
    } catch (e) {
      // The user closed the browser's list without choosing: nothing to report.
      if (!(e instanceof DOMException && e.name === 'NotFoundError')) {
        setPhase({ kind: 'failed', message: message('error.portRefused', { message: String(e) }) })
      }
    }
  }

  const start = async () => {
    if (!port) {
      return
    }
    const controller = new AbortController()
    abort.current = controller
    setPhase({ kind: 'running', done: 0, total: transfer.transferSize })
    let first: Mark | undefined
    const options = {
      signal: controller.signal,
      onProgress: (done: number, total: number) => {
        const at = Date.now()
        first ??= { at, done }
        setPhase({ kind: 'running', done, total, start: first, at })
      },
    }
    const result = props.direction === 'read' ? await transfer.read(port, options) : await transfer.write(port, options)
    abort.current = null
    if (controller.signal.aborted && reading) {
      setPhase({ kind: 'idle' })
    } else if (controller.signal.aborted) {
      setPhase({ kind: 'failed', message: message(guide.writeStopped ?? 'error.stoppedWriting') })
    } else if (!result.ok) {
      setPhase({ kind: 'failed', message: result.error })
    } else if (props.direction === 'read') {
      props.onRead(result.value as Uint8Array)
    } else {
      props.onWritten()
    }
  }

  const cancel = () => {
    if (running) {
      abort.current?.abort()
    } else {
      dialog.current?.close()
    }
  }

  /** The time passed and, once the speed is known, the time left and when the transfer ends. */
  const timeText = (): string => {
    if (phase.kind !== 'running' || !phase.start || phase.at === undefined) {
      return ''
    }
    const elapsed = durationText(phase.at - phase.start.at, i18n.language)
    const left = timeLeft(phase.start, { at: phase.at, done: phase.done }, phase.total)
    return left === null
      ? t('cable.elapsed', { elapsed })
      : t(transfer.endsEarly ? 'cable.timeAtMost' : 'cable.timeLeft', { elapsed, left: durationText(left, i18n.language), end: clockText(phase.at + left, phase.at, i18n.language) })
  }

  const portStep = (
    <li>
            <Rich id="cable.choosePort" />
            <div className="port">
              <button type="button" onClick={() => void choosePort()} disabled={running}>
                {port ? t('cable.chooseAnother') : t('cable.choose')}
              </button>
              <span className={port ? '' : 'muted'}>{port ? textOf(portLabel(port.getInfo())) : t('cable.noPort')}</span>
            </div>
            <details className="help">
              <summary>{t('cable.notListed')}</summary>
              <ul>
                <li>{t('cable.unplug')}</li>
                <li>{t('cable.closeOthers')}</li>
                <li>
                  <Rich id="cable.linux" />
                </li>
                <li>
                  <Rich id={guide.windowsDriver} />
                </li>
              </ul>
            </details>
          </li>
  )

  return (
    <dialog
      ref={dialog}
      className="editor radio"
      onClose={onClose}
      onCancel={(e) => {
        // Escape stops a transfer first, and closes the dialog only when nothing is running.
        if (running) {
          e.preventDefault()
          abort.current?.abort()
        }
      }}
      aria-labelledby="radio-title"
    >
      <form
        method="dialog"
        onSubmit={(e) => {
          e.preventDefault()
          void start()
        }}
      >
        <header>
          <h2 id="radio-title">{reading ? t('cable.readTitle') : t('cable.writeTitle')}</h2>
        </header>

        {reading && guide.readWarning && <p className="warning">{tr(guide.readWarning)}</p>}
        {!reading && guide.writeWarning && <p className="warning">{tr(guide.writeWarning)}</p>}
        {props.direction === 'write' && props.warning && (
          <p className="warning strong" role="alert">
            {props.warning}
          </p>
        )}

        <ol className="steps">
          <li>
            <Rich id={guide.connect} />
          </li>
          {!guide.portAfterPrepare && portStep}
          <li>
            <Rich id={guide.prepare} />
            {guide.prepareWarning && (
              <p className="warning">
                <Rich id={guide.prepareWarning} />
              </p>
            )}
          </li>
          {guide.portAfterPrepare && portStep}
          <li>
            <Rich id={(reading ? undefined : guide.startWrite) ?? guide.startRead} />
          </li>
        </ol>
        {reading && guide.readNote && (
          <p>
            <Rich id={guide.readNote} />
          </p>
        )}

        {phase.kind === 'running' && (
          <div className="transfer" role="status">
            <progress max={phase.total} value={transfer.endsEarly ? undefined : phase.done} />
            <span>{transfer.endsEarly ? t('cable.received', { done: phase.done }) : t('cable.progress', { done: phase.done, total: phase.total })}</span>
          </div>
        )}
        {phase.kind === 'running' && <p className="hint">{timeText()}</p>}
        {phase.kind === 'failed' && (
          <p className="field-error" role="alert">
            {textOf(phase.message)}
          </p>
        )}

        {!reading && <p className="hint">{tr(guide.writeStopped ?? 'cable.writeHint')}</p>}

        <footer>
          <button type="button" onClick={cancel}>
            {running ? t('cable.stop') : t('cable.cancel')}
          </button>
          <button type="submit" className={reading ? 'primary' : 'primary danger-fill'} disabled={port === null || running}>
            {running ? (reading ? t('cable.reading') : t('cable.writing')) : reading ? t('cable.startReading') : t('cable.startWriting')}
          </button>
        </footer>
      </form>
    </dialog>
  )
}
