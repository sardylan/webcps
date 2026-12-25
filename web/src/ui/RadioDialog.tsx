import { useEffect, useRef, useState } from 'react'
import type { Result } from '../codec/result'
import type { TransferOptions } from '../serial/port'
import { portLabel } from '../serial/support'
import type { CableGuide } from './model'

export type RadioDirection = 'read' | 'write'

/** The radio's side of the transfer: its steps and protocol. */
interface Transfer {
  guide: CableGuide
  baudText: string
  transferSize: number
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
  | { kind: 'running'; done: number; total: number }
  | { kind: 'failed'; message: string }

/** Reads or writes the radio's memory through the cable, guiding the user through each step. */
export function RadioDialog(props: Props) {
  const { direction, onClose, transfer } = props
  const { guide } = transfer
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
        setPhase({ kind: 'failed', message: `The port cannot be used: ${String(e)}` })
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
    const options = {
      signal: controller.signal,
      onProgress: (done: number, total: number) => setPhase({ kind: 'running', done, total }),
    }
    const result = props.direction === 'read' ? await transfer.read(port, options) : await transfer.write(port, options)
    abort.current = null
    if (controller.signal.aborted && reading) {
      setPhase({ kind: 'idle' })
    } else if (controller.signal.aborted) {
      setPhase({ kind: 'failed', message: "Writing was stopped: the radio's memory may be incomplete. Write again." })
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

  const portStep = (
    <li>
            <strong>Choose the serial port.</strong> The browser lists the ports it can see: pick the one of the cable.
            <div className="port">
              <button type="button" onClick={() => void choosePort()} disabled={running}>
                {port ? 'Choose another port…' : 'Choose port…'}
              </button>
              <span className={port ? '' : 'muted'}>{port ? portLabel(port.getInfo()) : 'no port chosen'}</span>
            </div>
            <details className="help">
              <summary>The cable is not in the list?</summary>
              <ul>
                <li>Unplug the cable and plug it in again, then choose again.</li>
                <li>Close any other program that may be using the port, such as a programming or APRS application.</li>
                <li>
                  <strong>Linux:</strong> your user needs access to serial ports, usually by being in the{' '}
                  <code>dialout</code> group (log out and in again after adding it).
                </li>
                <li>
                  <strong>Windows:</strong> {guide.windowsDriver}; the cable then
                  appears as a COM port in the Device Manager.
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
          <h2 id="radio-title">{reading ? 'Read from radio' : 'Write to radio'}</h2>
        </header>

        {reading && guide.readWarning && <p className="warning">{guide.readWarning}</p>}
        {!reading && <p className="warning">{guide.writeWarning}</p>}
        {props.direction === 'write' && props.warning && (
          <p className="warning strong" role="alert">
            {props.warning}
          </p>
        )}

        <ol className="steps">
          <li>{guide.connect}</li>
          {guide.portAfterPrepare ? <li>{guide.prepare}</li> : portStep}
          {guide.portAfterPrepare ? portStep : <li>{guide.prepare}</li>}
          <li>{reading ? guide.startRead : guide.startWrite}</li>
        </ol>

        {phase.kind === 'running' && (
          <div className="transfer" role="status">
            <progress max={phase.total} value={phase.done} />
            <span>
              {phase.done.toLocaleString()} of {phase.total.toLocaleString()} bytes
            </span>
          </div>
        )}
        {phase.kind === 'failed' && (
          <p className="field-error" role="alert">
            {phase.message}
          </p>
        )}

        <p className="hint">
          {reading
            ? "The radio's memory is read into this page only."
            : 'Stopping in the middle may leave the radio with an incomplete memory: then write again.'}{' '}
          The port is used at {transfer.baudText}.
        </p>

        <footer>
          <button type="button" onClick={cancel}>
            {running ? 'Stop' : 'Cancel'}
          </button>
          <button type="submit" className={reading ? 'primary' : 'primary danger-fill'} disabled={port === null || running}>
            {running ? (reading ? 'Reading…' : 'Writing…') : reading ? 'Start reading' : 'Start writing'}
          </button>
        </footer>
      </form>
    </dialog>
  )
}
