import { useEffect, useMemo, useRef, useState, type DragEvent, type MouseEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { brandPath } from '../devices'
import { textOf, tr } from '../i18n'
import { browserSerialSupport } from '../serial/support'
import { ChannelTable } from './ChannelTable'
import { ConfirmDialog } from './ConfirmDialog'
import { downloadFile } from './download'
import { OpenFileIcon, ReadRadioIcon, SaveFileIcon, WriteRadioIcon } from './icons'
import { enabledCount, filterChannels } from './listing'
import type { ModelImage, PanelTab, RadioModel, SaveFormat } from './model'
import { RadioDialog, type RadioDirection } from './RadioDialog'
import { Rich } from './Rich'
import type { Settings } from './settings'
import { LanguageSwitch } from './LanguageSwitch'
import { SiteFooter } from './SiteFooter'
import { SiteTitle } from './SiteTitle'
import { changesText, sameMemory } from './unsaved'

/** Something that loses the unsaved changes, waiting for the user's confirmation. */
interface Pending {
  leaving: boolean
  /** Only what is typed in the open tab is lost, not the changes. */
  typedOnly?: boolean
  go: () => void
}

/** The text is made when drawn, so that it follows the language. */
type Notice = { kind: 'error' | 'info'; text: () => string }

interface Props<I extends ModelImage> {
  /** The radio: its codec, dialogs and cable protocol. */
  model: RadioModel<I>
  /** Display settings, kept by DevicePage in local storage. */
  settings: Settings
  onSettings: (change: Partial<Settings>) => void
}

/** The editor of one radio's image: channels, settings, file and cable. The same for every radio. */
export function Editor<I extends ModelImage>({ model, settings, onSettings }: Props<I>) {
  const { t, i18n } = useTranslation()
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

  const tabs = useMemo(() => (image ? model.tabs(image) : []), [model, image])
  const panel: PanelTab<I> | undefined = model.panels.find((p) => p.id === settings.tab)
  // A tab stored for another radio falls back to this radio's first one.
  const tab =
    panel || tabs.some((t) => t.id === settings.tab)
      ? settings.tab
      : (tabs[0]?.id ?? '')
  /** The channel tab to go back to, for a radio that shows them all in one. */
  const [channelTab, setChannelTab] = useState<string | null>(null)

  const { brand, name } = model.device
  const pageTitle = t('editor.pageTitle', { brand: brand.name, radio: name })
  useEffect(() => {
    document.title = pageTitle
  }, [pageTitle])

  // The views hold texts: they are made again when the language changes.
  const { language } = i18n
  const channels = useMemo(() => (image && language ? model.channels(image) : []), [model, image, language])

  const changed = useMemo(
    () =>
      new Set(
        loaded && image
          ? channels.map((c) => c.slot).filter((slot) => model.isChanged(loaded, image, slot))
          : [],
      ),
    [model, loaded, image, channels],
  )

  // Changes are saved by exporting the file or by writing it to the radio.
  const panelsChanged = useMemo(
    () => new Set(loaded && image ? model.panels.filter((p) => p.changed(loaded, image)).map((p) => p.id) : []),
    [model, loaded, image],
  )
  const settingsEdited = panelsChanged.size > 0
  /** Number of things changed, for the save buttons: channels, and each tab of settings as one. */
  const changeCount = changed.size + panelsChanged.size
  const changesUnsaved = useMemo(
    () => image !== null && changeCount > 0 && !(exported && sameMemory(image, exported)),
    [image, exported, changeCount],
  )
  const unsaved = changesUnsaved || settingsTyped
  const changesNow = () => changesText(changed.size, settingsEdited)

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

  /** Opens another tab, once the user confirms when settings typed in this one would be lost. */
  const openTab = (id: string) => {
    if (id !== tab) {
      const go = () => {
        if (!panel) {
          setChannelTab(tab)
        }
        onSettings({ tab: id })
      }
      if (settingsTyped) {
        setPending({ leaving: false, typedOnly: true, go })
      } else {
        go()
      }
    }
  }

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
  const show = (next: I, text: () => string) => {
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
      show(result.value, () => model.loadedNotice(result.value))
    } else {
      setNotice({ kind: 'error', text: () => `${file.name}: ${textOf(result.error)}` })
    }
  }

  const openFile = (file: File) => discarding(() => void loadFile(file))

  const writeBlocked = image ? model.cable.writeBlocked(image) : t('editor.openFirst')

  const saveFile = (format: SaveFormat<I>) => {
    if (image) {
      const file = format.file(image)
      downloadFile(file.name, file.bytes)
      setExported(image)
      setNotice({ kind: 'info', text: () => model.exportedNotice(file.name, changesNow()) })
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
  const { write } = model.cable
  const settingsMissing = image && panel ? (panel.missing?.(image) ?? null) : null
  const { groupedTabs } = model
  /** The tab button the open tab belongs to. */
  const tabButton = groupedTabs && !panel ? 'tab-channels' : `tab-${tab}`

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
            title={t('editor.back', { brand: brand.name })}
            onClick={leave}
          >
            ← {brand.name}
          </a>
          <h1>{t('editor.heading', { radio: name })}</h1>
        </div>
        <div className="actions">
          <div className="group" role="group" aria-label={t('editor.fileGroup')}>
            <span className="group-label">{t('editor.file')}</span>
            <label className="button" title={t('editor.openTitle')}>
              <OpenFileIcon />
              {t('editor.open')}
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
                  title={blocked ?? tr(format.title)}
                  onClick={() => saveFile(format)}
                >
                  <SaveFileIcon />
                  {t('editor.save', { format: format.label })}
                </button>
              )
            })}
            {changeCount > 0 && <span className="changes">{t('editor.changed', { count: changeCount })}</span>}
          </div>
          {serial.available && (
            <div className="group" role="group" aria-label={t('editor.radioGroup')}>
              <span className="group-label">{t('editor.radio')}</span>
              <button type="button" title={t('editor.readTitle')} onClick={() => discarding(() => setRadio('read'))}>
                <ReadRadioIcon />
                {t('editor.read')}
              </button>
              {write && (
                <button
                  type="button"
                  disabled={writeBlocked !== null}
                  title={image && writeBlocked !== null ? writeBlocked : t('editor.writeTitle')}
                  onClick={() => setRadio('write')}
                >
                  <WriteRadioIcon />
                  {t('editor.write')}
                </button>
              )}
            </div>
          )}
        </div>
        <LanguageSwitch />
      </header>

      {notice && (
        <p className={`notice ${notice.kind}`} role={notice.kind === 'error' ? 'alert' : 'status'}>
          {notice.text()}
          <button type="button" className="link" onClick={() => setNotice(null)} aria-label={t('editor.dismiss')}>
            ×
          </button>
        </p>
      )}

      {image === null ? (
        <Welcome serial={serial} />
      ) : (
        <main>
          <div className="tabs" role="tablist" aria-label={t('editor.tabs')}>
            {groupedTabs && (
              <button
                type="button"
                role="tab"
                id="tab-channels"
                aria-selected={!panel}
                aria-controls="channel-list"
                className={panel ? '' : 'active'}
                onClick={() => panel && openTab(tabs.find((group) => group.id === channelTab)?.id ?? tabs[0]?.id ?? '')}
              >
                {tr(groupedTabs.label)} <span className="count">{t('editor.enabled', { count: channels.filter((c) => c.used).length })}</span>
              </button>
            )}
            {(groupedTabs ? [] : tabs).map((group) => (
              <button
                key={group.id}
                type="button"
                role="tab"
                id={`tab-${group.id}`}
                aria-selected={tab === group.id}
                aria-controls="channel-list"
                className={tab === group.id ? 'active' : ''}
                onClick={() => openTab(group.id)}
              >
                {textOf(group.label)}{' '}
                <span className="count">{t('editor.enabled', { count: enabledCount(channels, group.id, model.tabOf) })}</span>
              </button>
            ))}
            {model.panels.map(({ id, label }) => (
              <button
                key={id}
                type="button"
                role="tab"
                id={`tab-${id}`}
                aria-selected={tab === id}
                aria-controls="settings-panel"
                className={tab === id ? 'active' : ''}
                onClick={() => openTab(id)}
              >
                {tr(label)}
                {panelsChanged.has(id) && <span className="count">{t('editor.settingsChanged')}</span>}
              </button>
            ))}
          </div>

          {panel ? (
            <div id="settings-panel" role="tabpanel" aria-labelledby={tabButton}>
              {settingsMissing === null ? (
                <panel.Panel
                  key={`${panel.id} ${settingsRevision}`}
                  image={image}
                  changed={panelsChanged.has(panel.id)}
                  onSave={setImage}
                  onTyped={setSettingsTyped}
                  onRevert={() => {
                    if (loaded) {
                      setImage(panel.restore(image, loaded))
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
                {groupedTabs && (
                  <label>
                    {tr(groupedTabs.group)}
                    <select value={tab} onChange={(e) => openTab(e.target.value)}>
                      {tabs.map((group) => (
                        <option key={group.id} value={group.id}>
                          {textOf(group.label)}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
                <label>
                  {t('editor.show')}
                  <select value={settings.show} onChange={(e) => onSettings({ show: e.target.value as Settings['show'] })}>
                    <option value="enabled">{t('editor.showEnabled')}</option>
                    <option value="all">{t('editor.showAll')}</option>
                  </select>
                </label>
                <label className="grow">
                  {t('editor.search')}
                  <input
                    type="search"
                    value={settings.search}
                    placeholder={t('editor.searchHint', { example: model.slotLabel(11) })}
                    onChange={(e) => onSettings({ search: e.target.value })}
                  />
                </label>
              </div>

              <div id="channel-list" role="tabpanel" aria-labelledby={tabButton}>
                <ChannelTable
                  rows={shown}
                  changed={changed}
                  slotLabel={model.slotLabel}
                  onEdit={setEditing}
                  onToggle={(slot, enabled) => setImage((current) => current && model.setEnabled(current, slot, enabled))}
                />
                <p className="count-line">
                  {t('editor.shown', { count: shown.length, tab: textOf(tabs.find((group) => group.id === tab)?.label ?? '') })}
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
              show(result.value, () => tr(model.cable.readNotice))
            } else {
              setNotice({ kind: 'error', text: () => tr('editor.radioMemory', { error: textOf(result.error) }) })
            }
            setRadio(null)
          }}
          onClose={() => setRadio(null)}
        />
      )}
      {radio === 'write' && image && write && (
        <RadioDialog
          direction="write"
          transfer={{ ...model.cable, write: (port, options) => write(port, image, options) }}
          warning={model.cable.writeCheck?.(image) ?? null}
          onWritten={() => {
            // The radio now holds this image: nothing is left unsaved.
            setExported(image)
            setRadio(null)
            setNotice({
              kind: 'info',
              text: () => tr('editor.written', { changes: changesNow() }),
            })
          }}
          onClose={() => setRadio(null)}
        />
      )}

      {pending && (
        <ConfirmDialog
          title={pending.leaving ? t('discard.leaveTitle') : t('discard.title')}
          confirm={pending.leaving ? t('discard.leave') : t('discard.discard')}
          cancel={pending.leaving ? t('discard.stay') : t('discard.keep')}
          onConfirm={() => {
            setPending(null)
            pending.go()
          }}
          onCancel={() => setPending(null)}
        >
          {changesUnsaved && !pending.typedOnly && (
            <p>
              <Rich id="discard.unsaved" values={{ changes: changesNow() }} />
            </p>
          )}
          {settingsTyped && (
            <p>
              <Rich id="discard.typed" values={{ tab: panel ? tr(panel.label) : '' }} />
            </p>
          )}
          <p>{pending.leaving ? t('discard.lostLeaving') : t('discard.lost')}</p>
        </ConfirmDialog>
      )}

      <SiteFooter>
        {image && (
          <span>
            {image.fileName} · {t('editor.changed', { count: changed.size })}{' '}
            {changed.size > 0 &&
              `(${[...changed].slice(0, 5).map(model.slotLabel).join(', ')}${changed.size > 5 ? '…' : ''})`}
            {settingsEdited && ` · ${t('editor.footerSettings')}`}
          </span>
        )}
      </SiteFooter>
    </div>
  )
}
