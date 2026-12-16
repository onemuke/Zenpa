import { money, compactMoney, amountText } from '../data/format'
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

const visible = { money, compactMoney, amountText, privacy: false }
const mask = () => '••••'
const hidden = { money: mask, compactMoney: mask, amountText: mask, privacy: true }

export function useDisplayMoney(): typeof visible {
  return usePrivacyMode() ? hidden : visible
}
