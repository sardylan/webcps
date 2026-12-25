import { useEffect, useMemo, useRef, useState, type DragEvent, type MouseEvent } from 'react'
import { brandPath } from '../devices'
import { browserSerialSupport } from '../serial/support'
import { ChannelTable } from './ChannelTable'
import { ConfirmDialog } from './ConfirmDialog'
import { downloadFile } from './download'
import { OpenFileIcon, ReadRadioIcon, SaveFileIcon, WriteRadioIcon } from './icons'
import { enabledCount, filterChannels } from './listing'
import type { ModelImage, RadioModel, SaveFormat } from './model'
import { RadioDialog, type RadioDirection } from './RadioDialog'
import type { Settings } from './settings'
import { SiteFooter } from './SiteFooter'
import { SiteTitle } from './SiteTitle'
import { changesText, sameMemory } from './unsaved'

/** Something that loses the unsaved changes, waiting for the user's confirmation. */
interface Pending {
  leaving: boolean
  go: () => void
}

type Notice = { kind: 'error' | 'info'; text: string }

/** The tab id of the radio settings, next to the radio's channel tabs. */
const SETTINGS_TAB = 'settings'

interface Props<I extends ModelImage> {
  /** The radio: its codec, dialogs and cable protocol. */
  model: RadioModel<I>
  /** Display settings, kept by DevicePage in local storage. */
  settings: Settings
  onSettings: (change: Partial<Settings>) => void
}

/** The editor of one radio's image: channels, settings, file and cable. The same for every radio. */
export function Editor<I extends ModelImage>({ model, settings, onSettings }: Props<I>) {
  const [loaded, setLoaded] = useState<I | null>(null)
  const [image, setImage] = useState<I | null>(null)
  const [exported, setExported] = useState<I | null>(null)
  const [editing, setEditing] = useState<number | null>(null)
  const [notice, setNotice] = useState<Notice | null>(null)
  const [dragging, setDragging] = useState(false)
  /** The cable transfer in progress, if its dialog is open. */
  const [radio, setRadio] = useState<RadioDirection | null>(null)
  /** Settings typed in the panel but not saved into the image yet. */
  const [settingsTyped, setSettingsTyped] = useState(false)
  const [pending, setPending] = useState<Pending | null>(null)
  /** True once the user confirmed leaving, so that the browser does not ask again. */
  const leaving = useRef(false)
  const serial = useMemo(() => browserSerialSupport(), [])
  /** Bumped to reset the settings form when the settings change from outside it. */
  const [settingsRevision, setSettingsRevision] = useState(0)

  // A tab stored for another radio falls back to this radio's first one.
  const tab =
    settings.tab === SETTINGS_TAB || model.tabs.some((t) => t.id === settings.tab)
      ? settings.tab
      : (model.tabs[0]?.id ?? SETTINGS_TAB)

  const channels = useMemo(() => (image ? model.channels(image) : []), [model, image])

  const changed = useMemo(
    () =>
      new Set(
        loaded && image
          ? Array.from({ length: model.slotCount }, (_, slot) => slot).filter((slot) => model.isChanged(loaded, image, slot))
          : [],
      ),
    [model, loaded, image],
  )

  // Changes are saved by exporting the file or by writing it to the radio.
  const settingsEdited = loaded !== null && image !== null && model.settings.changed(loaded, image)
  /** Number of things changed, for the save buttons: channels, and the settings as one. */
  const changeCount = changed.size + (settingsEdited ? 1 : 0)
  const changesUnsaved = useMemo(
    () => image !== null && changeCount > 0 && !(exported && sameMemory(image, exported)),
    [image, exported, changeCount],
  )
  const unsaved = changesUnsaved || settingsTyped
  const changedText = changesText(changed.size, settingsEdited)

  // Closing or reloading the page, or going back, asks first when there are unsaved changes. Browsers
  // show only their own question here; the page's links ask with ConfirmDialog (leave).
  useEffect(() => {
    if (!unsaved) {
      return undefined
    }
    const warn = (e: BeforeUnloadEvent) => {
      if (!leaving.current) {
        e.preventDefault()
      }
    }
    // The browser may bring this page back as it was left.
    const back = () => {
      leaving.current = false
    }
    window.addEventListener('beforeunload', warn)
    window.addEventListener('pageshow', back)
    return () => {
      window.removeEventListener('beforeunload', warn)
      window.removeEventListener('pageshow', back)
    }
  }, [unsaved])

  const shown = useMemo(
    () => filterChannels(channels, { ...settings, tab }, model.tabOf, model.slotLabel, changed),
    [channels, settings, tab, model, changed],
  )

  /** Does something that loses the unsaved changes, once the user confirms when there are any. */
  const discarding = (go: () => void) => (unsaved ? setPending({ leaving: false, go }) : go())

  /** Click on a link to another page of the site; one that opens a new tab leaves nothing. */
  const leave = (e: MouseEvent<HTMLAnchorElement>) => {
    if (!unsaved || e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) {
      return
    }
    e.preventDefault()
    const { href } = e.currentTarget
    setPending({
      leaving: true,
      go: () => {
        leaving.current = true
        window.location.assign(href)
      },
    })
  }

  /** Shows a new image, from a file or from the radio. */
  const show = (next: I, text: string) => {
    setLoaded(next)
    setSettingsRevision((n) => n + 1)
    setImage(next)
    setExported(next)
    setEditing(null)
    setNotice({ kind: 'info', text })
  }

  const loadFile = async (file: File) => {
    const result = model.load(file.name, new Uint8Array(await file.arrayBuffer()))
    if (result.ok) {
      show(result.value, model.loadedNotice(result.value))
    } else {
      setNotice({ kind: 'error', text: `${file.name}: ${result.error}` })
    }
  }

  const openFile = (file: File) => discarding(() => void loadFile(file))

  const writeBlocked = image ? model.cable.writeBlocked(image) : 'Open a file or read the radio first'

  const saveFile = (format: SaveFormat<I>) => {
    if (image) {
      const file = format.file(image)
      downloadFile(file.name, file.bytes)
      setExported(image)
      setNotice({ kind: 'info', text: model.exportedNotice(file.name, changedText) })
    }
  }

  const drop = (e: DragEvent) => {
    e.preventDefault()
    setDragging(false)
    const file = e.dataTransfer.files[0]
    if (file) {
      openFile(file)
    }
  }

  const { ChannelDialog, Welcome } = model
  const SettingsPanel = model.settings.Panel
  const settingsMissing = image ? model.settings.missing(image) : null

  return (
    <div
      className={`app ${dragging ? 'dragging' : ''}`}
      onDragOver={(e) => {
        e.preventDefault()
        setDragging(true)
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={drop}
    >
      <header className="topbar">
        <div className="title">
          <SiteTitle root="../" onClick={leave} />
          <a
            className="button"
            href={`../${brandPath(model.device.brand)}`}
            title={`Back to the ${model.device.brand.name} radios`}
            onClick={leave}
          >
            ← {model.device.brand.name}
          </a>
          <h1>{model.device.name} editor</h1>
        </div>
        <div className="actions">
          <div className="group" role="group" aria-label="File on this computer">
            <span className="group-label">File</span>
            <label className="button" title="Open a file from this computer">
              <OpenFileIcon />
              Open…
              <input
                type="file"
                accept={model.accept}
                hidden
                onChange={(e) => {
                  const file = e.target.files?.[0]
                  e.target.value = ''
                  if (file) {
                    openFile(file)
                  }
                }}
              />
            </label>
            {model.saveFormats.map((format, i) => {
              const blocked = image ? format.blocked(image) : null
              return (
                <button
                  key={format.label}
                  type="button"
                  className={i === 0 ? 'primary' : ''}
                  disabled={image === null || blocked !== null}
                  title={blocked ?? format.title}
                  onClick={() => saveFile(format)}
                >
                  <SaveFileIcon />
                  Save {format.label}
                </button>
              )
            })}
            {changeCount > 0 && <span className="changes">{changeCount} changed</span>}
          </div>
          {serial.available && (
            <div className="group" role="group" aria-label="Radio, through the cable">
              <span className="group-label">Radio</span>
              <button type="button" title="Read the radio's memory through the cable" onClick={() => discarding(() => setRadio('read'))}>
                <ReadRadioIcon />
                Read…
              </button>
              <button
                type="button"
                disabled={writeBlocked !== null}
                title={image && writeBlocked !== null ? writeBlocked : "Write this memory to the radio through the cable"}
                onClick={() => setRadio('write')}
              >
                <WriteRadioIcon />
                Write…
              </button>
            </div>
          )}
        </div>
      </header>

      {notice && (
        <p className={`notice ${notice.kind}`} role={notice.kind === 'error' ? 'alert' : 'status'}>
          {notice.text}
          <button type="button" className="link" onClick={() => setNotice(null)} aria-label="dismiss">
            ×
          </button>
        </p>
      )}

      {image === null ? (
        <Welcome serial={serial} />
      ) : (
        <main>
          <div className="tabs" role="tablist" aria-label="group of channels, or the radio settings">
            {model.tabs.map((t) => (
              <button
                key={t.id}
                type="button"
                role="tab"
                id={`tab-${t.id}`}
                aria-selected={tab === t.id}
                aria-controls="channel-list"
                className={tab === t.id ? 'active' : ''}
                onClick={() => onSettings({ tab: t.id })}
              >
                {t.label} <span className="count">{enabledCount(channels, t.id, model.tabOf)} enabled</span>
              </button>
            ))}
            <button
              type="button"
              role="tab"
              id={`tab-${SETTINGS_TAB}`}
              aria-selected={tab === SETTINGS_TAB}
              aria-controls="settings-panel"
              className={tab === SETTINGS_TAB ? 'active' : ''}
              onClick={() => onSettings({ tab: SETTINGS_TAB })}
            >
              Radio settings{settingsEdited && <span className="count">changed</span>}
            </button>
          </div>

          {tab === SETTINGS_TAB ? (
            <div id="settings-panel" role="tabpanel" aria-labelledby={`tab-${SETTINGS_TAB}`}>
              {settingsMissing === null ? (
                <SettingsPanel
                  key={settingsRevision}
                  image={image}
                  changed={settingsEdited}
                  onSave={setImage}
                  onTyped={setSettingsTyped}
                  onRevert={() => {
                    if (loaded) {
                      setImage(model.settings.restore(image, loaded))
                      setSettingsRevision((n) => n + 1)
                    }
                  }}
                />
              ) : (
                <p className="welcome">{settingsMissing}</p>
              )}
            </div>
          ) : (
            <>
              <div className="toolbar">
                <label>
                  Show
                  <select value={settings.show} onChange={(e) => onSettings({ show: e.target.value as Settings['show'] })}>
                    <option value="enabled">enabled channels</option>
                    <option value="all">all slots</option>
                  </select>
                </label>
                <label className="grow">
                  Search
                  <input
                    type="search"
                    value={settings.search}
                    placeholder={`name, frequency or channel (${model.slotLabel(11)})`}
                    onChange={(e) => onSettings({ search: e.target.value })}
                  />
                </label>
              </div>

              <div id="channel-list" role="tabpanel" aria-labelledby={`tab-${tab}`}>
                <ChannelTable
                  rows={shown}
                  changed={changed}
                  slotLabel={model.slotLabel}
                  onEdit={setEditing}
                  onToggle={(slot, enabled) => setImage((current) => current && model.setEnabled(current, slot, enabled))}
                />
                <p className="count-line">
                  {shown.length} slot{shown.length === 1 ? '' : 's'} shown in {model.tabs.find((t) => t.id === tab)?.label}
                </p>
              </div>
            </>
          )}
        </main>
      )}

      {image && editing !== null && (
        <ChannelDialog
          key={editing}
          image={image}
          slot={editing}
          changed={changed.has(editing)}
          onSave={(next) => {
            setImage(next)
            setEditing(null)
          }}
          onRevert={() => {
            if (loaded) {
              setImage(model.restoreChannel(image, loaded, editing))
            }
            setEditing(null)
          }}
          onClose={() => setEditing(null)}
        />
      )}

      {radio === 'read' && (
        <RadioDialog
          direction="read"
          transfer={{ ...model.cable, write: () => Promise.reject(new Error('not writing')) }}
          onRead={(bytes) => {
            const result = model.cable.fromRadio(bytes)
            if (result.ok) {
              show(result.value, model.cable.readNotice)
            } else {
              setNotice({ kind: 'error', text: `Radio memory: ${result.error}` })
            }
            setRadio(null)
          }}
          onClose={() => setRadio(null)}
        />
      )}
      {radio === 'write' && image && (
        <RadioDialog
          direction="write"
          transfer={{ ...model.cable, write: (port, options) => model.cable.write(port, image, options) }}
          warning={model.cable.writeCheck?.(image) ?? null}
          onWritten={() => {
            // The radio now holds this image: nothing is left unsaved.
            setExported(image)
            setRadio(null)
            setNotice({
              kind: 'info',
              text: `Written to the radio, with ${changedText}. The radio restarts with the new memory.`,
            })
          }}
          onClose={() => setRadio(null)}
        />
      )}

      {pending && (
        <ConfirmDialog
          title={pending.leaving ? 'Leave this page?' : 'Discard the changes?'}
          confirm={pending.leaving ? 'Leave without saving' : 'Discard the changes'}
          cancel={pending.leaving ? 'Stay on this page' : 'Keep editing'}
          onConfirm={() => {
            setPending(null)
            pending.go()
          }}
          onCancel={() => setPending(null)}
        >
          {changesUnsaved && (
            <p>
              Not saved to a file or written to the radio: <strong>{changedText}</strong>.
            </p>
          )}
          {settingsTyped && (
            <p>
              Typed in <strong>Radio settings</strong>, but not confirmed with <strong>Save settings</strong>: one or more
              settings.
            </p>
          )}
          <p>{pending.leaving ? 'If you leave now, they are lost.' : 'If you go on, they are lost.'}</p>
        </ConfirmDialog>
      )}

      <SiteFooter>
        {image && (
          <span>
            {image.fileName} · {changed.size} changed{' '}
            {changed.size > 0 &&
              `(${[...changed].slice(0, 5).map(model.slotLabel).join(', ')}${changed.size > 5 ? '…' : ''})`}
            {settingsEdited && ' · settings changed'}
          </span>
        )}
      </SiteFooter>
    </div>
  )
}
