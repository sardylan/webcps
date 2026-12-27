import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { textOf, tr } from '../i18n'
import { ChannelTable } from './ChannelTable'
import { useItems } from './items'
import { filterChannels } from './listing'
import type { ChannelView, ModelImage, RadioModel } from './model'
import type { Settings } from './settings'

interface Props<I extends ModelImage> {
  model: RadioModel<I>
  onImage: (image: I) => void
  image: I
  loaded: I | null
  /** Of every tab. */
  channels: readonly ChannelView[]
  changed: ReadonlySet<number>
  /** The open tab is one of the image. */
  settings: Settings
  onSettings: (change: Partial<Settings>) => void
  onEdit: (slot: number) => void
}

/** A tab of channels: its filters, and the table with the controls of the items. */
export function ChannelList<I extends ModelImage>({ model, image, loaded, channels, changed, settings, onSettings, onImage, onEdit }: Props<I>) {
  const { t } = useTranslation()
  const { arrange } = model
  const { tab, show, search } = settings
  const shown = useMemo(
    () => filterChannels(channels, { tab, show, search }, model.tabOf, model.slotLabel, changed),
    [channels, tab, show, search, model, changed],
  )
  const ofTab = channels.filter((c) => model.tabOf(c.slot) === tab)
  const slotAt = (index: number): number => shown[index]?.slot ?? -1
  const groupOf = (slot: number): string | null => arrange?.groupOf(slot) ?? null

  // A new channel goes in the first free place, else where one is switched off, of the tab's first group.
  const firstSlot = ofTab[0]?.slot
  const places = ofTab.filter((c) => !c.used && groupOf(c.slot) !== null && firstSlot !== undefined && groupOf(c.slot) === groupOf(firstSlot))
  const free = (places.find((c) => c.empty) ?? places[0])?.slot
  const removable = ofTab.filter((c) => !c.empty && groupOf(c.slot) !== null).map((c) => c.slot)

  /** A place never used holds nothing to switch on. */
  const switchAll = (indexes: number[], enabled: boolean) =>
    onImage(indexes.filter((i) => !shown[i]?.empty).reduce((next, i) => model.setEnabled(next, slotAt(i), enabled), image))
  const items = useItems({
    count: shown.length,
    scope: `${tab} ${show} ${search}`,
    label: (i) => model.slotLabel(slotAt(i)),
    groupOf: (i) => groupOf(slotAt(i)),
    onOrder: arrange
      ? (order) => {
          const slots = shown.map((c) => c.slot)
          onImage(arrange.order(image, slots, order.map(slotAt)))
        }
      : undefined,
    onRemove: (indexes) => arrange && onImage(arrange.remove(image, indexes.map(slotAt))),
    kept: (i) => (shown[i]?.empty ? t('channels.empty') : null),
    add: { label: t('channels.add'), onAdd: free === undefined ? null : () => onEdit(free) },
    removeText: arrange?.removeText === undefined ? undefined : () => tr(arrange.removeText ?? ''),
    clear: { text: tr(arrange?.clearText ?? 'channels.clearText'), onClear: arrange && removable.length > 0 ? () => onImage(arrange.remove(image, removable)) : null },
    onRevert:
      arrange && loaded && ofTab.some((c) => changed.has(c.slot))
        ? () => onImage(arrange.restore(image, loaded, ofTab.map((c) => c.slot)))
        : null,
    bulk: (indexes) => (
      <>
        <button type="button" disabled={indexes.every((i) => shown[i]?.empty)} onClick={() => switchAll(indexes, true)}>
          {t('channels.switchOn')}
        </button>
        <button type="button" disabled={indexes.every((i) => shown[i]?.empty)} onClick={() => switchAll(indexes, false)}>
          {t('channels.switchOff')}
        </button>
      </>
    ),
  })

  return (
    <>
      <div className="toolbar">
        <label>
          {t('editor.show')}
          <select value={show} onChange={(e) => onSettings({ show: e.target.value as Settings['show'] })}>
            <option value="enabled">{t('editor.showEnabled')}</option>
            <option value="all">{t('editor.showAll')}</option>
          </select>
        </label>
        <label className="grow">
          {t('editor.search')}
          <input
            type="search"
            value={search}
            placeholder={t('editor.searchHint', { example: model.slotLabel(11) })}
            onChange={(e) => onSettings({ search: e.target.value })}
          />
        </label>
      </div>
      {arrange && items.bar}

      <div id="channel-list" role="tabpanel" aria-labelledby={`tab-${tab}`}>
        <ChannelTable
          rows={shown}
          changed={changed}
          slotLabel={model.slotLabel}
          onEdit={onEdit}
          onToggle={(slot, enabled) => onImage(model.setEnabled(image, slot, enabled))}
          items={arrange && items}
        />
        <p className="count-line">
          {t('editor.shown', { count: shown.length, tab: textOf(model.tabs(image).find((group) => group.id === tab)?.label ?? '') })}
        </p>
      </div>
    </>
  )
}
