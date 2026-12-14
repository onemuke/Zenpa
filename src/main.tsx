import { Capacitor } from '@capacitor/core'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'
import { warmFeedback } from './native/feedback'
import { initUiPreferences } from './native/preferences'
import { AnimationProvider } from './ui/animation'
import './styles.css'

document.documentElement.toggleAttribute('data-android', Capacitor.getPlatform() === 'android')
initUiPreferences()
const editableSelector = 'input:not([readonly]):not([disabled]):not([type="checkbox"]):not([type="radio"]):not([type="file"]):not([type="button"]):not([type="submit"]):not([type="reset"]):not([type="range"]):not([type="color"]), textarea:not([readonly]):not([disabled]), [contenteditable="true"]'
const isEditableTarget = (target: EventTarget | null) => {
  const element = target instanceof Element ? target : target instanceof Node ? target.parentElement : null
  return !!element?.closest(editableSelector)
}
const lockInteraction = (event: Event) => {
  if (!isEditableTarget(event.target)) event.preventDefault()
}
document.addEventListener('selectstart', lockInteraction, true)
document.addEventListener('contextmenu', lockInteraction, true)
document.addEventListener('dragstart', lockInteraction, true)
window.addEventListener('pointerup', warmFeedback, { capture: true, once: true })
window.addEventListener('keydown', warmFeedback, { capture: true, once: true })
createRoot(document.getElementById('root')!).render(<StrictMode><AnimationProvider><App /></AnimationProvider></StrictMode>)

if (import.meta.env.PROD && !Capacitor.isNativePlatform() && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    void navigator.serviceWorker.register(new URL('sw.js', document.baseURI))
      .catch(error => console.warn('离线缓存未启用', error))
  })
}
