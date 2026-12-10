import { useLayoutEffect, useRef } from 'react'

type BackHandler = () => boolean | void
const handlers: BackHandler[] = []

export function handleBack() {
  for (let index = handlers.length - 1; index >= 0; index--) {
    if (handlers[index]() !== false) return true
  }
  return false
}

export function useBackHandler(active: boolean, handler: BackHandler) {
  const latest = useRef(handler)
  useLayoutEffect(() => { latest.current = handler }, [handler])

  useLayoutEffect(() => {
    if (!active) return
    const entry = () => latest.current()
    handlers.push(entry)
    return () => { handlers.splice(handlers.indexOf(entry), 1) }
  }, [active])
}
