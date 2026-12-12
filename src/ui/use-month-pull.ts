import { useMotionValue, useTransform } from 'motion/react'
import { useEffect, useState } from 'react'
import type { RefObject } from 'react'
import { shiftMonth } from '../data/format'

const threshold = 64

export function useMonthPull(page: RefObject<HTMLDivElement | null>, month: string, latest: string, onMonth: (value: string) => void) {
  const [pull, setPull] = useState<{ target: string; direction: 'up' | 'down'; armed: boolean }>()
  const reveal = useMotionValue(0)
  const scan = useTransform(reveal, value => value / 50)
  const offset = useTransform(reveal, value => value + 'px')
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
      if (gesture.edgeY === undefined) {
        const root = document.scrollingElement ?? document.documentElement
        const atEdge = direction === 'up' ? root.scrollHeight - root.clientHeight - root.scrollTop <= 2 : root.scrollTop <= 2
        if (atEdge && (direction === 'up' ? month > '0001-01' : month < latest)) {
          gesture.direction = direction
          gesture.edgeY = gesture.lastY
        }
      }
      gesture.lastY = touch.clientY
      if (gesture.edgeY === undefined) return
      const distance = Math.max(0, (touch.clientY - gesture.edgeY) * (direction === 'up' ? -1 : 1))
      if (distance && event.cancelable) event.preventDefault()
      const visible = distance > 8
      const armed = distance >= threshold
      if (visible !== (reveal.get() > 0) || armed !== gesture.armed) {
        setPull(visible ? { direction, armed, target: shiftMonth(month, direction === 'up' ? -1 : 1) } : undefined)
      }
      gesture.armed = armed
      reveal.set(visible ? Math.min(50, distance * .55) : 0)
    }
    function finish(event: TouchEvent) {
      const completed = gesture
      gesture = undefined
      reveal.set(0)
      setPull(undefined)
      if (event.type === 'touchend' && completed?.armed) onMonth(shiftMonth(month, completed.direction === 'up' ? -1 : 1))
    }
    element.addEventListener('touchstart', start, { passive: true })
    element.addEventListener('touchmove', move, { passive: false })
    element.addEventListener('touchend', finish)
    element.addEventListener('touchcancel', finish)
    return () => {
      reveal.set(0)
      setPull(undefined)
      element.removeEventListener('touchstart', start)
      element.removeEventListener('touchmove', move)
      element.removeEventListener('touchend', finish)
      element.removeEventListener('touchcancel', finish)
    }
  }, [page, month, latest, onMonth, reveal])
  return { pull, scan, offset }
}
