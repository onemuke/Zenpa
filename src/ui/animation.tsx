import { createContext, useContext, useEffect, useLayoutEffect, useMemo, useState, useSyncExternalStore } from 'react'
import type { ReactNode } from 'react'
import { AnimatePresence, LazyMotion, MotionConfig, domMax } from 'motion/react'

export const motionTime = { micro: 0.13, page: 0.22, sheet: 0.22, close: 0.18, row: 0.16, data: 0.36 }
export const motionEase = [0.2, 0.75, 0.25, 1] as const
export const motionSpring = { type: 'spring', stiffness: 470, damping: 39, mass: 0.85 } as const
export const pressSpring = { type: 'spring', stiffness: 630, damping: 23, mass: .55 } as const
export const pageMotion = {
  enter: (direction: number) => ({ opacity: 0.25, x: direction * 36 }),
  open: { opacity: 1, x: 0, transition: { duration: 0.18, ease: motionEase } },
}
export const editorMotion = {
  enter: { x: '-3%', y: '9%', opacity: .35 },
  open: { x: '0%', y: '0%', opacity: 1, transition: { duration: .19, ease: motionEase } },
  posted: { x: '32%', y: '54%', rotate: 7, opacity: 0, transition: { delay: .12, duration: .16, ease: [.4, 0, .7, 1] as const } },
  closing: { y: '32%', scale: .86, rotate: 5, opacity: 0, transition: { duration: .16, ease: [.55, 0, .85, .45] as const } },
}
export const entryMotion = {
  ...editorMotion,
  enter: { y: '14%', opacity: .2 },
  open: { y: '0%', opacity: 1, transition: { duration: .23, ease: [.22, .58, .28, 1] as const } },
}
export const sheetMotion = {
  enter: { y: '100%' },
  open: { y: 0 },
  closing: { y: '100%', transition: { duration: motionTime.close, ease: motionEase } },
}
export const quickEditMotion = {
  enter: { y: 44, opacity: 0 },
  open: { y: 0, opacity: 1, transition: { duration: .16, ease: motionEase } },
  closing: { y: 44, opacity: 0, transition: { duration: .12, ease: 'easeIn' as const } },
}
export const feedbackMotion = {
  initial: { opacity: 0, y: 6 }, animate: { opacity: 1, y: 0 },
  exit: { opacity: 0, y: 3, transition: { duration: motionTime.micro, ease: motionEase } },
}

const preferenceKey = 'zenpa-reduce-motion'
const query = '(prefers-reduced-motion: reduce)'
const cssNames = ['micro', 'sheet', 'close'] as const
const AnimationContext = createContext({
  reduced: false, systemReduced: false, setReduced: (_: boolean) => {},
})

function subscribeToSystem(change: () => void) {
  const media = window.matchMedia(query)
  media.addEventListener('change', change)
  return () => media.removeEventListener('change', change)
}

function readSystem() { return window.matchMedia(query).matches }

export function AnimationProvider({ children }: { children: ReactNode }) {
  const systemReduced = useSyncExternalStore(subscribeToSystem, readSystem, () => false)
  const [userReduced, setUserReduced] = useState(() => {
    try { return localStorage.getItem(preferenceKey) === 'true' } catch { return false }
  })
  const reduced = systemReduced || userReduced
  useEffect(() => {
    let pressed: { button: HTMLButtonElement; pointerId: number } | undefined
    const release = () => {
      pressed?.button.removeAttribute('data-pressing')
      pressed = undefined
    }
    const start = (event: PointerEvent) => {
      if (!event.isPrimary || event.button !== 0 || !(event.target instanceof Element)) return
      release()
      const button = event.target.closest<HTMLButtonElement>('button:not(:disabled)')
      if (!button || button.closest('[inert]')) return
      pressed = { button, pointerId: event.pointerId }
      button.setAttribute('data-pressing', '')
    }
    const end = (event: PointerEvent) => {
      if (event.pointerId === pressed?.pointerId) release()
    }
    window.addEventListener('pointerdown', start, true)
    window.addEventListener('pointerup', end, true)
    window.addEventListener('pointercancel', end, true)
    window.addEventListener('blur', release)
    return () => {
      window.removeEventListener('pointerdown', start, true)
      window.removeEventListener('pointerup', end, true)
      window.removeEventListener('pointercancel', end, true)
      window.removeEventListener('blur', release)
      release()
    }
  }, [])
  const value = useMemo(() => ({
    reduced, systemReduced,
    setReduced(enabled: boolean) {
      setUserReduced(enabled)
      try { localStorage.setItem(preferenceKey, String(enabled)) } catch { /* The current session keeps the preference. */ }
    },
  }), [reduced, systemReduced])

  useLayoutEffect(() => {
    const root = document.documentElement
    root.dataset.reducedMotion = String(reduced)
    for (const name of cssNames) root.style.setProperty('--motion-' + name, Math.round(motionTime[name] * 1000) + 'ms')
    root.style.setProperty('--motion-ease', 'cubic-bezier(' + motionEase.join(',') + ')')
  }, [reduced])

  return <AnimationContext.Provider value={value}>
    <MotionConfig reducedMotion={reduced ? 'always' : 'never'} transition={{ ease: motionEase }}>
      <LazyMotion features={domMax} strict>{children}</LazyMotion>
    </MotionConfig>
  </AnimationContext.Provider>
}

export function useAnimationPreference() { return useContext(AnimationContext) }

export function DialogPresence({ children, settlement }: { children: ReactNode; settlement?: 'burst' | 'quick' }) {
  return <AnimatePresence propagate custom={settlement}>{children}</AnimatePresence>
}
