import { useEffect, useState } from 'react'
import type { RefObject } from 'react'
import { shiftMonth } from '../data/format'
import { triggerFeedback } from '../native/feedback'

const threshold = 64

export function useMonthPull(page: RefObject<HTMLDivElement | null>, month: string, latest: string, onMonth: (value: string) => void) {
  const [pull, setPull] = useState<{ target: string; direction: 'up' | 'down'; distance: number }>()
  useEffect(() => {
    const element = page.current
    if (!element) return
    let gesture: { id: number; x: number; y: number; lastY: number; edgeY?: number; direction?: 'up' | 'down'; armed: boolean } | undefined

    function start(event: TouchEvent) {
      const touch = event.touches[0]
      gesture = event.touches.length === 1 && !(event.target instanceof Element && event.target.closest('[data-swipe-open], dialog'))
        ? { id: touch.identifier, x: touch.clientX, y: touch.clientY, lastY: touch.clientY, armed: false } : undefined
    }
    function move(event: TouchEvent) {
      const touch = event.touches[0]
      if (!gesture || event.touches.length !== 1 || touch.identifier !== gesture.id) return
      const dy = touch.clientY - gesture.y
      const dx = touch.clientX - gesture.x
      if (!gesture.direction && Math.abs(dx) > 12 && Math.abs(dx) > Math.abs(dy)) { gesture = undefined; return }
      if (Math.abs(dy) < 6 && gesture.edgeY === undefined) return
      const direction = gesture.direction ?? (dy < 0 ? 'up' : 'down')
      const root = document.scrollingElement ?? document.documentElement
      const atEdge = direction === 'up' ? root.scrollHeight - root.clientHeight - root.scrollTop <= 2 : root.scrollTop <= 2
      if (gesture.edgeY === undefined && (atEdge && (direction === 'up' ? month > '0001-01' : month < latest))) {
        gesture.direction = direction
        gesture.edgeY = gesture.lastY
      }
      gesture.lastY = touch.clientY
      if (gesture.edgeY === undefined) return
      const distance = Math.max(0, (touch.clientY - gesture.edgeY) * (direction === 'up' ? -1 : 1))
      if (distance && event.cancelable) event.preventDefault()
      if (distance >= threshold && !gesture.armed) triggerFeedback('select')
      gesture.armed = distance >= threshold
      setPull(distance > 8 ? { direction, distance, target: shiftMonth(month, direction === 'up' ? -1 : 1) } : undefined)
    }
    function finish(event: TouchEvent) {
      const completed = gesture
      gesture = undefined
      setPull(undefined)
      if (event.type === 'touchend' && completed?.armed) onMonth(shiftMonth(month, completed.direction === 'up' ? -1 : 1))
    }
    element.addEventListener('touchstart', start, { passive: true })
    element.addEventListener('touchmove', move, { passive: false })
    element.addEventListener('touchend', finish)
    element.addEventListener('touchcancel', finish)
    return () => {
      element.removeEventListener('touchstart', start)
      element.removeEventListener('touchmove', move)
      element.removeEventListener('touchend', finish)
      element.removeEventListener('touchcancel', finish)
    }
  }, [page, month, latest, onMonth])
  return pull && { ...pull, armed: pull.distance >= threshold, reveal: Math.min(50, pull.distance * .55) }
}
