import { Capacitor } from '@capacitor/core'
import { Haptics, ImpactStyle, NotificationType } from '@capacitor/haptics'

type Feedback = 'key' | 'select' | 'success' | 'danger'

const soundKey = 'bookie:sound-enabled'
const hapticsKey = 'bookie:haptics-enabled'

function enabled(key: string) {
  try { return localStorage.getItem(key) !== 'false' } catch { return true }
}
function savePreference(key: string, value: boolean) {
  try { localStorage.setItem(key, String(value)) } catch { /* Storage can be unavailable. */ }
}
export const soundEnabled = () => enabled(soundKey)
export const setSoundEnabled = (value: boolean) => savePreference(soundKey, value)
export const hapticsEnabled = () => enabled(hapticsKey)
export const setHapticsEnabled = (value: boolean) => savePreference(hapticsKey, value)

const tones = {
  key: [[740, 450, 0, .025, .035]],
  select: [[510, 860, 0, .035, .045]],
  success: [[580, 740, 0, .043, .055], [810, 1180, .037, .052, .047]],
  danger: [[430, 240, 0, .06, .045]],
} as const
let audio: AudioContext | undefined

export function triggerFeedback(kind: Feedback) {
  if (Capacitor.isNativePlatform() && hapticsEnabled()) {
    const pulse = kind === 'success' ? Haptics.notification({ type: NotificationType.Success })
      : kind === 'danger' ? Haptics.notification({ type: NotificationType.Warning })
      : Haptics.impact({ style: ImpactStyle.Light })
    void pulse.catch(() => {})
  }
  if (!soundEnabled() || !window.AudioContext) return
  try {
    if (!audio) {
      const session = (navigator as Navigator & { audioSession?: { type: string } }).audioSession
      if (session) session.type = 'ambient'
      audio = new AudioContext()
    }
    const context = audio
    const play = () => {
      if (!soundEnabled() || context.state !== 'running') return
      for (const [start, end, delay, duration, volume] of tones[kind]) {
        const time = context.currentTime + delay
        const tone = context.createOscillator()
        const envelope = context.createGain()
        tone.type = 'triangle'
        tone.frequency.setValueAtTime(start, time)
        tone.frequency.exponentialRampToValueAtTime(end, time + duration)
        envelope.gain.setValueAtTime(.001, time)
        envelope.gain.linearRampToValueAtTime(volume, time + .004)
        envelope.gain.exponentialRampToValueAtTime(.001, time + duration)
        tone.connect(envelope).connect(context.destination)
        tone.start(time)
        tone.stop(time + duration)
        tone.onended = () => { tone.disconnect(); envelope.disconnect() }
      }
    }
    if (context.state === 'running') play()
    else if (navigator.userActivation?.isActive !== false) void context.resume().then(play).catch(() => {})
  } catch { /* Audio is optional when the output is unavailable. */ }
}
