import { useMotionValue, useTransform } from 'motion/react'
import { useEffect, useState } from 'react'
import type { RefObject } from 'react'
import { shiftMonth } from '../data/format'
import { triggerFeedback } from '../native/feedback'

const threshold = 160

export function useMonthPull(page: RefObject<HTMLDivElement | null>, month: string, latest: string, onMonth: (value: string) => void) {
  const [pull, setPull] = useState<{ target: string; direction: 'up' | 'down'; armed: boolean }>()
  const reveal = useMotionValue(0)
  const scan = useTransform(reveal, value => value / 50)
  const offset = useTransform(reveal, value => value + 'px')
  useEffect(() => {
    const element = page.current
    if (!element) return
    let gesture: { id: number; x: number; y: number; up: boolean; down: boolean; direction?: 'up' | 'down'; armed: boolean } | undefined
    let listeningMove = false

    function detachMove() {
      if (!listeningMove) return
      listeningMove = false
      element!.removeEventListener('touchmove', move)
    }

    function start(event: TouchEvent) {
      const touch = event.touches[0]
      gesture = undefined
      detachMove()
      if (event.touches.length !== 1 || (event.target instanceof Element && event.target.closest('[data-swipe-open], dialog, .zenpa-list'))) {
        reveal.set(0)
        setPull(undefined)
        return
      }
      const root = document.scrollingElement ?? document.documentElement
      const up = root.scrollHeight - root.clientHeight - root.scrollTop <= 2 && month > '0001-01'
      const down = root.scrollTop <= 2 && month < latest
      if (up || down) {
        gesture = { id: touch.identifier, x: touch.clientX, y: touch.clientY, up, down, armed: false }
        listeningMove = true
        element!.addEventListener('touchmove', move, { passive: false })
      }
    }
    function move(event: TouchEvent) {
      const touch = event.touches[0]
      if (!gesture || event.touches.length !== 1 || touch.identifier !== gesture.id) return
      const dy = touch.clientY - gesture.y
      const dx = touch.clientX - gesture.x
      if (!gesture.direction && Math.abs(dx) > 12 && Math.abs(dx) * 1.5 > Math.abs(dy)) { gesture = undefined; detachMove(); return }
      if (!gesture.direction) {
        if (Math.abs(dy) < 12) return
        const direction = dy < 0 ? 'up' : 'down'
        if (!gesture[direction]) { gesture = undefined; detachMove(); return }
        gesture.direction = direction
      }
      const direction = gesture.direction
      const distance = Math.max(0, dy * (direction === 'up' ? -1 : 1))
      if (distance && event.cancelable) event.preventDefault()
      const visible = distance > 8
      const armed = distance >= threshold && distance >= Math.abs(dx) * 1.5
      if (armed && !gesture.armed) triggerFeedback('select')
      if (visible !== (reveal.get() > 0) || armed !== gesture.armed) {
        setPull(visible ? { direction, armed, target: shiftMonth(month, direction === 'up' ? -1 : 1) } : undefined)
      }
      gesture.armed = armed
      reveal.set(visible ? Math.min(50, distance / threshold * 50) : 0)
    }
    function finish(event: TouchEvent) {
      const completed = gesture
      gesture = undefined
      detachMove()
      reveal.set(0)
      setPull(undefined)
      if (event.type === 'touchend' && completed?.armed) onMonth(shiftMonth(month, completed.direction === 'up' ? -1 : 1))
    }
    element.addEventListener('touchstart', start, { passive: true })
    element.addEventListener('touchend', finish, { passive: true })
    element.addEventListener('touchcancel', finish, { passive: true })
    return () => {
      detachMove()
      reveal.set(0)
      setPull(undefined)
      element.removeEventListener('touchstart', start)
      element.removeEventListener('touchend', finish)
      element.removeEventListener('touchcancel', finish)
    }
  }, [page, month, latest, onMonth, reveal])
  return { pull, scan, offset }
}
