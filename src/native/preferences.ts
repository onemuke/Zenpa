import { useSyncExternalStore } from 'react'

const privacyKey = 'zenpa:privacy-mode'
const skipStartupKey = 'zenpa:skip-startup'
const prefEvent = 'zenpa:ui-preferences'

function readFlag(key: string) {
  try { return localStorage.getItem(key) === 'true' } catch { return false }
}

function writeFlag(key: string, value: boolean) {
  try { localStorage.setItem(key, String(value)) } catch { /* ignore */ }
  window.dispatchEvent(new Event(prefEvent))
}

function subscribe(change: () => void) {
  window.addEventListener(prefEvent, change)
  return () => window.removeEventListener(prefEvent, change)
}

export const privacyModeEnabled = () => readFlag(privacyKey)
export function setPrivacyMode(value: boolean) {
  writeFlag(privacyKey, value)
  if (typeof document !== 'undefined') document.documentElement.toggleAttribute('data-privacy', value)
}
export function usePrivacyMode() {
  return useSyncExternalStore(subscribe, privacyModeEnabled, () => false)
}

export const skipStartupEnabled = () => readFlag(skipStartupKey)
export function setSkipStartup(value: boolean) {
  writeFlag(skipStartupKey, value)
}
export function useSkipStartup() {
  return useSyncExternalStore(subscribe, skipStartupEnabled, () => false)
}

export function initUiPreferences() {
  if (typeof document !== 'undefined') {
    document.documentElement.toggleAttribute('data-privacy', privacyModeEnabled())
  }
}
