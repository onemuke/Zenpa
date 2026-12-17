import { useEffect, useRef, useState, type PointerEvent, type ReactNode } from 'react'
import { triggerFeedback } from '../native/feedback'

type Drag = {
  pointer: number; from: number; to: number; start: number; y: number; scroll: number
  timer: number; frame: number; active: boolean; update: () => void
}

export function SortableList<T extends { id: string; name: string }>({ items, busy, move, children }: {
  items: T[]; busy: boolean; move: (item: T, distance: number) => void; children: (item: T) => ReactNode
}) {
  const list = useRef<HTMLDivElement>(null)
  const drag = useRef<Drag | null>(null)
  const [preview, setPreview] = useState<{ from: number; to: number; offset: number; height: number; slot: number; rowHeight: number }>()
  const suppress = useRef(false)

  useEffect(() => {
    const node = list.current!
    const blockScroll = (event: TouchEvent) => {
      if (drag.current?.active && event.cancelable) event.preventDefault()
    }
    node.addEventListener('touchmove', blockScroll, { passive: false })
    return () => {
      node.removeEventListener('touchmove', blockScroll)
      if (drag.current) {
        clearTimeout(drag.current.timer)
        cancelAnimationFrame(drag.current.frame)
      }
    }
  }, [])

  function begin(event: PointerEvent<HTMLDivElement>, from: number) {
    suppress.current = false
    if (busy || items.length < 2 || !event.isPrimary || event.button !== 0) return
    const row = event.currentTarget
    const handle = (event.target as Element).closest('.sort-grip')
    if (!handle && (event.target as Element).closest('.template-pin')) return
    const target = (event.target as Element).closest('button') ?? row
    target.setPointerCapture(event.pointerId)
    const scroller = row.closest<HTMLElement>('.sheet-scroll')
    const scrollTop = () => scroller?.scrollTop ?? window.scrollY
    const state: Drag = {
      pointer: event.pointerId, from, to: from, start: event.clientY, y: event.clientY,
      scroll: scrollTop(), timer: 0, frame: 0, active: false, update,
    }
    drag.current = state
    let positions: number[]
    let rowHeight: number
    let height: number
    function update() {
      const delta = state.y - state.start + scrollTop() - state.scroll
      const top = positions[from]
      const offset = Math.max(-top, Math.min(delta, positions[items.length] - height - top))
      let to = from
      while (to > 0 && top + offset < (positions[to] + positions[to - 1]) / 2) to--
      while (to < items.length - 1 && top + offset + height > (positions[to + 1] + positions[to + 2]) / 2) to++
      state.to = to
      const slot = to > from ? positions[to + 1] - height : positions[to]
      setPreview({ from, to, offset, height, slot, rowHeight })
      const bounds = scroller?.getBoundingClientRect()
      const edge = state.y < (bounds?.top ?? 0) + 48 ? -1 : state.y > (bounds?.bottom ?? window.innerHeight) - 48 ? 1 : 0
      cancelAnimationFrame(state.frame)
      if (edge) state.frame = requestAnimationFrame(() => {
        const before = scrollTop()
        if (scroller) scroller.scrollTop += edge * 7
        else window.scrollBy(0, edge * 7)
        if (before !== scrollTop()) update()
      })
    }
    function lift() {
      const node = list.current!
      const gap = parseFloat(getComputedStyle(node).rowGap)
      positions = Array.from(node.children, child => (child as HTMLElement).offsetTop)
      positions.push(node.offsetHeight + gap)
      rowHeight = row.offsetHeight
      height = rowHeight + gap
      state.active = true
      suppress.current = true
      triggerFeedback('select')
      update()
    }
    if (handle) lift()
    else state.timer = window.setTimeout(lift, 340)
  }

  function finish(event: PointerEvent<HTMLDivElement>) {
    const state = drag.current
    if (!state || event.pointerId !== state.pointer) return
    clearTimeout(state.timer)
    cancelAnimationFrame(state.frame)
    drag.current = null
    setPreview(undefined)
    if (event.type === 'pointerup' && state.active && state.from !== state.to) {
      move(items[state.from], state.to - state.from)
    }
  }

  return <div ref={list} className="sort-list" onContextMenu={event => event.preventDefault()}
    onClickCapture={event => { if (event.detail && suppress.current) event.stopPropagation() }}>
    {preview && <div aria-hidden="true" className="sort-slot" style={{ top: preview.slot, height: preview.rowHeight }} />}
    {items.map((item, index) => {
      let shift = 0
      if (preview) {
        const { from, to, offset, height } = preview
        if (index === from) shift = offset
        else if (index > from && index <= to) shift = -height
        else if (index < from && index >= to) shift = height
      }
      return <div className="sort-row" key={item.id} data-lifted={preview?.from === index || undefined}
        style={{ translate: '0 ' + shift + 'px' }} onPointerDown={event => begin(event, index)}
        onPointerMove={event => {
          const state = drag.current
          if (!state || state.pointer !== event.pointerId) return
          state.y = event.clientY
          if (state.active) state.update()
          else if (Math.abs(state.y - state.start) > 8) finish(event)
        }} onPointerUp={finish} onPointerCancel={finish} onLostPointerCapture={finish}>
        {children(item)}
        {items.length > 1 && <button type="button" className="sort-grip" disabled={busy}
          aria-label={'拖动排序 ' + item.name} aria-keyshortcuts="ArrowUp ArrowDown"
          onKeyDown={event => {
            const step = event.key === 'ArrowUp' ? -1 : event.key === 'ArrowDown' ? 1 : 0
            if (!step) return
            event.preventDefault()
            if (items[index + step]) move(item, step)
          }}><span aria-hidden="true" /></button>}
      </div>
    })}
  </div>
}
