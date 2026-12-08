import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'
import { AnimationProvider } from './ui/animation'
import './styles.css'

createRoot(document.getElementById('root')!).render(<StrictMode><AnimationProvider><App /></AnimationProvider></StrictMode>)

if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    void navigator.serviceWorker.register(new URL('sw.js', document.baseURI))
      .catch(error => console.warn('离线缓存未启用', error))
  })
}
