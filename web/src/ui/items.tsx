// The controls that every table of items has (doc/guidelines/radio.md): add, remove, checkboxes for several
// items, moving, "revert all" and "delete all". The table draws its own columns around them.

import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { tr } from '../i18n'
import { ConfirmDialog } from './ConfirmDialog'
import { orderMoved } from './picking'
import { useMoveButtons, useReorder } from './reorder'

/** An item is known here by its place among the rows, from 0. */
export interface ItemsOptions {
  count: number
  /** The item's name, for the texts of its buttons. */
  label: (index: number) => string
  /** What the rows are, such as the search that found them: the ticks are dropped when it changes. */
  scope?: string
  /** Rows trade places only within a group; one in no group (null) stays where it is, and is not removed. */
  groupOf?: (index: number) => string | null
  /** Gets the old places in their new order. Missing when the order is not free, null when it cannot change now. */
  onOrder?: ((order: number[]) => void) | null
  onRemove: (indexes: number[]) => void
  /** Why an item cannot be removed, or null. */
  kept?: (index: number) => string | null
  /** How many items the radio needs. */
  atLeast?: number
  /** Asked before removing, where that takes more than the items themselves. */
  removeText?: (indexes: number[]) => string
  /** Missing where items are added in another way, below the table. */
  add?: { label: string; onAdd: (() => void) | null; /** The new one is the last row, whose name is typed next. */ typed?: boolean }
  /** The question says what else goes, and what stays; `onClear` is null when there is nothing to delete. Missing for places that always exist. */
  clear?: { text: string; onClear: (() => void) | null }
  /** Null when nothing was changed. */
  onRevert: (() => void) | null
  revertText?: string
  /** What else can be done with the ticked items. */
  bulk?: (indexes: number[]) => ReactNode
}

export interface Items {
  /** The buttons above the table; the question they ask is drawn with them. */
  bar: ReactNode
  /** The heading of the first column, with the checkbox of all the rows. */
  heading: ReactNode
  /** The first cell of a row: its checkbox, and where it is dragged from. */
  pick: (index: number) => ReactNode
  /** What the row needs to be dropped on. */
  row: (index: number) => ReturnType<ReturnType<typeof useReorder>['target']>
  /** The buttons at the end of a row. */
  actions: (index: number) => ReactNode
}

interface Asked {
  title: string
  text: string
  confirm: string
  go: () => void
}

const NONE: ReadonlySet<number> = new Set()

export function useItems({
  count,
  label,
  scope = '',
  groupOf = () => '',
  onOrder,
  onRemove,
  kept = () => null,
  atLeast = 0,
  removeText,
  add,
  clear,
  onRevert,
  revertText,
  bulk,
}: ItemsOptions): Items {
  const id = useId()
  const [asked, setAsked] = useState<Asked | null>(null)
  const rows = `${count} ${scope}`
  const [ticks, setTicks] = useState({ rows, places: NONE })
  // Ticks on other rows say nothing about these.
  const ticked = ticks.rows === rows ? ticks.places : NONE
  const tick = (places: ReadonlySet<number>) => setTicks({ rows, places })
  const places = [...ticked].sort((a, b) => a - b)
  const [first = 0] = places
  const last = places.at(-1) ?? 0

  const adding = useRef(false)
  useEffect(() => {
    if (adding.current) {
      adding.current = false
      document.getElementById(`${id}pick${count - 1}`)?.closest('tr')?.querySelector<HTMLInputElement>('input:not([type=checkbox])')?.focus()
    }
  }, [count, id])

  const canMove = (group: readonly number[], to: number): boolean => {
    const target = to >= 0 && to < count ? groupOf(to) : null
    return Boolean(onOrder) && target !== null && group.every((i) => groupOf(i) === target)
  }
  const move = (group: ReadonlySet<number>, from: number, to: number) => {
    if (onOrder && canMove([...group], to)) {
      const order = orderMoved(count, group, from, to)
      onOrder(order)
      tick(new Set(order.flatMap((old, i) => (ticked.has(old) ? [i] : []))))
    }
  }
  const drag = useReorder((from, to) => move(ticked.has(from) ? ticked : new Set([from]), from, to))
  const moveButtons = useMoveButtons(count, (from, to) => move(new Set([from]), from, to), id, (from, to) => canMove([from], to))

  const drop = (indexes: number[]) => {
    const go = () => {
      tick(NONE)
      onRemove(indexes)
    }
    const [only = 0] = indexes
    if (removeText) {
      setAsked({
        title: indexes.length === 1 ? tr('items.removeOneTitle', { item: label(only) }) : tr('items.removeTitle', { count: indexes.length }),
        text: removeText(indexes),
        confirm: tr('items.remove'),
        go,
      })
    } else {
      go()
    }
  }
  /** Why these cannot be removed, or null. */
  const staying = (indexes: readonly number[]): string | null => (count - indexes.length < atLeast ? tr('items.atLeast', { count: atLeast }) : null)
  const removable = places.filter((i) => kept(i) === null)
  const free = Array.from({ length: count }, (_, i) => i).filter((i) => groupOf(i) !== null)
  const allTicked = places.length === free.length

  return {
    bar: (
      <>
        <div className="toolbar items-bar">
          {add && (
            <button type="button" disabled={!add.onAdd} onClick={() => {
              adding.current = add.typed ?? false
              add.onAdd?.()
            }}>
              {add.label}
            </button>
          )}
          <button
            type="button"
            disabled={!onRevert}
            onClick={() =>
              setAsked({
                title: tr('items.revertTitle'),
                text: revertText ?? tr('items.revertText'),
                confirm: tr('items.revertConfirm'),
                go: () => {
                  tick(NONE)
                  onRevert?.()
                },
              })
            }
          >
            {tr('items.revert')}
          </button>
          {clear && (
            <button
              type="button"
              disabled={!clear.onClear}
              onClick={() =>
                setAsked({
                  title: tr('items.clearTitle'),
                  text: clear.text,
                  confirm: tr('items.clearConfirm'),
                  go: () => {
                    tick(NONE)
                    clear.onClear?.()
                  },
                })
              }
            >
              {tr('items.clear')}
            </button>
          )}
          {places.length > 0 && (
            <div className="picked" role="group" aria-label={tr('items.selected')}>
              <span role="status">{tr('items.picked', { count: places.length })}</span>
              {onOrder !== undefined && (
                <>
                  <button type="button" disabled={!canMove(places, first - 1)} onClick={() => move(ticked, first, first - 1)}>
                    {tr('items.up')}
                  </button>
                  <button type="button" disabled={!canMove(places, last + 1)} onClick={() => move(ticked, last, last + 1)}>
                    {tr('items.down')}
                  </button>
                </>
              )}
              {bulk?.(places)}
              <button
                type="button"
                disabled={removable.length === 0 || staying(removable) !== null}
                title={staying(removable) ?? undefined}
                onClick={() => drop(removable)}
              >
                {tr('items.remove')}
              </button>
            </div>
          )}
        </div>
        {asked && (
          <ConfirmDialog
            title={asked.title}
            confirm={asked.confirm}
            cancel={tr('channel.cancel')}
            onConfirm={() => {
              setAsked(null)
              asked.go()
            }}
            onCancel={() => setAsked(null)}
          >
            <p>{asked.text}</p>
          </ConfirmDialog>
        )}
      </>
    ),
    heading: (
      <th scope="col" className="pick">
        <input
          type="checkbox"
          aria-label={tr('items.pickAll')}
          disabled={free.length === 0}
          checked={places.length > 0 && allTicked}
          ref={(box) => {
            if (box) box.indeterminate = places.length > 0 && !allTicked
          }}
          onChange={(e) => tick(e.target.checked ? new Set(free) : NONE)}
        />
      </th>
    ),
    pick: (index) => (
      <td className="pick">
        {groupOf(index) !== null && (
          <>
            {onOrder && (
              <span title={tr('items.drag')} {...drag.handle(index)}>
                <span aria-hidden="true">⠿</span>
              </span>
            )}
            <input
              type="checkbox"
              id={`${id}pick${index}`}
              aria-label={tr('items.pick', { item: label(index) })}
              checked={ticked.has(index)}
              onChange={(e) => tick(e.target.checked ? new Set([...ticked, index]) : new Set(places.filter((i) => i !== index)))}
            />
          </>
        )}
      </td>
    ),
    row: drag.target,
    actions: (index) => {
      const item = label(index)
      const why = kept(index) ?? staying([index])
      return groupOf(index) === null ? null : (
        <span className="row-actions">
          {onOrder !== undefined && moveButtons(index, item)}
          <button
            type="button"
            disabled={why !== null}
            title={why ?? tr('items.removeItem', { item })}
            aria-label={tr('items.removeItem', { item })}
            onClick={() => drop([index])}
          >
            ×
          </button>
        </span>
      )
    },
  }
}
