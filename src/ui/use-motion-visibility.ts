import { useCallback, useState } from 'react'

// IntersectionObserver 能感知滚出视口，但不能识别盖在页面上的原生 dialog。
const sheets = new Set<HTMLDialogElement>()
const listeners = new Set<() => void>()

export function refreshMotionVisibility() {
  for (const update of listeners) update()
}

export function watchSheet(sheet: HTMLDialogElement) {
  sheets.add(sheet)
  const observer = new ResizeObserver(refreshMotionVisibility)
  observer.observe(sheet)
  return () => {
    observer.disconnect()
    sheets.delete(sheet)
    refreshMotionVisibility()
  }
}

function covered(element: Element) {
  if (!sheets.size) return false
  const box = element.getBoundingClientRect()
  for (const sheet of [...sheets].reverse()) {
    if (sheet.contains(element)) break
    if (!sheet.open || sheet.classList.contains('headless-sheet')) continue
    const front = sheet.getBoundingClientRect()
    if (front.top <= Math.max(0, box.top) && front.bottom >= Math.min(innerHeight, box.bottom)
      && front.left <= Math.max(0, box.left) && front.right >= Math.min(innerWidth, box.right)) return true
  }
  return false
}

// 只控制循环动效，保留组件状态和一次性进出场动画。
export function useMotionVisibility() {
  const [visible, setVisible] = useState(!document.hidden)
  const observe = useCallback((element: Element | null) => {
    if (!element) return
    let inView = false
    const update = () => setVisible(inView && !document.hidden && !covered(element))
    const observer = new IntersectionObserver(entries => {
      inView = entries[entries.length - 1].isIntersecting
      update()
    })
    observer.observe(element)
    listeners.add(update)
    document.addEventListener('visibilitychange', update)
    return () => {
      observer.disconnect()
      listeners.delete(update)
      document.removeEventListener('visibilitychange', update)
    }
  }, [])
  return [observe, visible] as const
}
