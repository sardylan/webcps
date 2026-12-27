// Putting items in another order, by dragging one onto another or with a pair of buttons.

import { useEffect, useRef, useState, type DragEvent } from 'react'
import { tr } from '../i18n'

type Move = (from: number, to: number) => void

/** What an item needs to be dragged (`handle`, all of it or a part) and to be dropped on (`target`). */
export function useReorder(onMove: Move) {
  const [from, setFrom] = useState<number | null>(null)
  const [over, setOver] = useState<number | null>(null)
  const end = () => {
    setFrom(null)
    setOver(null)
  }
  const accept = (index: number) => (e: DragEvent) => {
    if (from !== null) {
      e.preventDefault()
      setOver(index)
    }
  }
  return {
    handle: (index: number) => ({
      draggable: true,
      onDragStart: (e: DragEvent) => {
        e.dataTransfer.effectAllowed = 'move'
        // Firefox drags nothing without data.
        e.dataTransfer.setData('text/plain', '')
        const row = e.currentTarget.closest('tr')
        if (row && row !== e.currentTarget) {
          const { left, top } = row.getBoundingClientRect()
          e.dataTransfer.setDragImage(row, e.clientX - left, e.clientY - top)
        }
        setFrom(index)
      },
      onDragEnd: end,
    }),
    target: (index: number) => ({
      'data-drop': from !== null && over === index && from !== index ? (from < index ? 'after' : 'before') : undefined,
      // Both are needed for a drop to be accepted.
      onDragEnter: accept(index),
      onDragOver: accept(index),
      onDrop: (e: DragEvent) => {
        if (from !== null) {
          e.preventDefault()
          if (from !== index) {
            onMove(from, index)
          }
          end()
        }
      },
    }),
  }
}

/** The buttons that move an item up and down; the focus moves with it. `list` tells apart two lists of a page. */
export function useMoveButtons(count: number, onMove: Move, list = '', canMove: (from: number, to: number) => boolean = () => true) {
  const focus = useRef<string | null>(null)

  useEffect(() => {
    const id = focus.current
    focus.current = null
    if (id !== null) {
      const button = document.getElementById(id) as HTMLButtonElement | null
      // At the end of the list only the other button works.
      const other = document.getElementById(id.startsWith('up') ? id.replace('up', 'down') : id.replace('down', 'up'))
      ;(button?.disabled ? other : button)?.focus()
    }
  })

  const step = (index: number, by: 1 | -1) => {
    focus.current = `${by < 0 ? 'up' : 'down'}-${list}${index + by}`
    onMove(index, index + by)
  }
  return (index: number, item: string) => (
    <>
      <button
        type="button"
        id={`up-${list}${index}`}
        disabled={index === 0 || !canMove(index, index - 1)}
        title={tr('move.up', { item })}
        aria-label={tr('move.up', { item })}
        onClick={() => step(index, -1)}
      >
        ↑
      </button>
      <button
        type="button"
        id={`down-${list}${index}`}
        disabled={index === count - 1 || !canMove(index, index + 1)}
        title={tr('move.down', { item })}
        aria-label={tr('move.down', { item })}
        onClick={() => step(index, 1)}
      >
        ↓
      </button>
    </>
  )
}
