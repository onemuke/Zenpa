import { Capacitor } from '@capacitor/core'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'
import { suspendHiddenFeedback, warmFeedback } from './native/feedback'
import { AnimationProvider } from './ui/animation'
import './styles.css'

document.documentElement.toggleAttribute('data-android', Capacitor.getPlatform() === 'android')
document.addEventListener('visibilitychange', suspendHiddenFeedback)
window.addEventListener('pointerup', warmFeedback, { capture: true, once: true })
window.addEventListener('keydown', warmFeedback, { capture: true, once: true })
createRoot(document.getElementById('root')!).render(<StrictMode><AnimationProvider><App /></AnimationProvider></StrictMode>)

if (import.meta.env.PROD && !Capacitor.isNativePlatform() && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    void navigator.serviceWorker.register(new URL('sw.js', document.baseURI))
      .catch(error => console.warn('离线缓存未启用', error))
  })
}
