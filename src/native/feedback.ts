import { Capacitor } from '@capacitor/core'
import { Haptics, ImpactStyle, NotificationType } from '@capacitor/haptics'

type Feedback = 'key' | 'select' | 'card' | 'success' | 'income' | 'danger' | 'undo'

const soundKey = 'zenpa:sound-enabled'
const hapticsKey = 'zenpa:haptics-enabled'
const temporary = new Map<string, boolean>()

function enabled(key: string) {
  if (temporary.has(key)) return temporary.get(key)!
  try { return localStorage.getItem(key) !== 'false' } catch { return true }
}
function savePreference(key: string, value: boolean) {
  try {
    localStorage.setItem(key, String(value))
    temporary.delete(key)
  } catch { temporary.set(key, value) }
}
export const soundEnabled = () => enabled(soundKey)
export const hapticsEnabled = () => enabled(hapticsKey)
export const setHapticsEnabled = (value: boolean) => savePreference(hapticsKey, value)
export function setSoundEnabled(value: boolean) {
  savePreference(soundKey, value)
  if (!value) {
    requestId++
    synth?.mute()
  }
}

let synth: ReturnType<typeof createSynth> | undefined
let requestId = 0

function createSynth(context: AudioContext) {
  // Reuse the noise samples, but start each brush at a different offset.
  const noise = context.createBuffer(1, Math.ceil(context.sampleRate * .18), context.sampleRate)
  const samples = noise.getChannelData(0)
  for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1

  const lowpass = context.createBiquadFilter()
  lowpass.type = 'lowpass'
  lowpass.frequency.value = 4300
  lowpass.Q.value = -3
  const limiter = context.createWaveShaper()
  limiter.curve = Float32Array.from({ length: 2049 }, (_, i) => .15 * Math.tanh((i / 1024 - 1) / .15))
  const voices = new Map<AudioScheduledSourceNode, GainNode>()
  let lastKey = -1
  let idleTimer: number | undefined
  let suspending = false

  function suspendIfIdle() {
    window.clearTimeout(idleTimer)
    if (voices.size || suspending || context.state !== 'running') return
    suspending = true
    void context.suspend().catch(() => {}).finally(() => { suspending = false })
  }

  // 连续按键共用一次唤醒，最后一个音符结束后才开始计时。
  function scheduleSleep() {
    window.clearTimeout(idleTimer)
    if (voices.size) return
    if (document.hidden || !soundEnabled()) suspendIfIdle()
    else idleTimer = window.setTimeout(suspendIfIdle, 1500)
  }

  function wake(warmOnly = false) {
    // 刚请求挂起时 state 仍可能是 running，此时也要发出恢复请求。
    if (suspending || context.state !== 'running') return context.resume().then(scheduleSleep)
    if (warmOnly) scheduleSleep()
  }

  // Times in milliseconds. The shared output stays connected only while voices are active.
  function play(kind: Feedback) {
    const now = context.currentTime + .002
    function voice(source: OscillatorNode | AudioBufferSourceNode, delay: number, length: number,
      peak: number, attack: number, band?: BiquadFilterNode) {
      const start = now + delay / 1000
      const end = start + length / 1000
      const envelope = context.createGain()
      const gain = envelope.gain
      gain.value = 0
      gain.setValueAtTime(0, start)
      gain.linearRampToValueAtTime(peak, start + attack / 1000)
      const decay = (length - attack) * (length > 100 ? .42 : .28)
      gain.exponentialRampToValueAtTime(peak * .38, start + (attack + decay) / 1000)
      gain.exponentialRampToValueAtTime(.0001, end - .002)
      gain.linearRampToValueAtTime(0, end)

      if (!voices.size) {
        window.clearTimeout(idleTimer)
        lowpass.connect(limiter).connect(context.destination)
      }
      voices.set(source, envelope)
      if (band) source.connect(band).connect(envelope)
      else source.connect(envelope)
      envelope.connect(lowpass)
      source.onended = () => {
        source.disconnect()
        band?.disconnect()
        envelope.disconnect()
        voices.delete(source)
        if (!voices.size) {
          lowpass.disconnect()
          limiter.disconnect()
          scheduleSleep()
        }
      }
      if ('buffer' in source) source.start(start, Math.random() * (noise.duration - length / 1000))
      else source.start(start)
      source.stop(end)
    }

    function tone(from: number, to: number, delay: number, length: number, peak: number, attack = 2) {
      const osc = context.createOscillator()
      const start = now + delay / 1000
      osc.frequency.setValueAtTime(from, start)
      osc.frequency.exponentialRampToValueAtTime(to, start + length * .65 / 1000)
      voice(osc, delay, length, peak, attack)
    }

    function brush(from: number, to: number, delay: number, length: number, peak: number, attack = 1) {
      const source = context.createBufferSource()
      source.buffer = noise
      const band = context.createBiquadFilter()
      band.type = 'bandpass'
      band.Q.value = .9
      band.frequency.setValueAtTime(from, now + delay / 1000)
      band.frequency.exponentialRampToValueAtTime(to, now + (delay + length) / 1000)
      voice(source, delay, length, peak, attack, band)
    }

    function chime(hz: number, delay: number, length: number, peak: number) {
      tone(hz * 1.002, hz, delay, length, peak, 4)
      tone(hz * 2.012, hz * 2, delay, length * .42, peak * .26)
    }

    switch (kind) {
      case 'key': {
        const gap = now - lastKey
        if (gap < .012) return
        lastKey = now
        const pitch = gap < .24 ? 1 + (Math.random() - .5) * .026 : 1
        tone(640 * pitch, 565 * pitch, 0, 39, .045, 1.1)
        tone(1650 * pitch, 1450 * pitch, 1, 17, .026, 1)
        brush(3050, 1520, 0, 14, .096)
        break
      }
      case 'select':
        brush(1900, 3500, 0, 18, .06)
        tone(610, 925, 0, 56, .061)
        tone(1320, 1850, 6, 34, .019)
        break
      case 'card':
        brush(850, 3550, 0, 89, .135, 23)
        brush(3400, 1300, 32, 47, .082, 7)
        tone(520, 340, 34, 38, .014)
        break
      case 'success':
        brush(1800, 3500, 0, 24, .05)
        chime(587.33, 0, 158, .054)
        chime(739.99, 10, 150, .04)
        chime(880, 23, 164, .047)
        break
      case 'income':
        chime(587.33, 0, 112, .048)
        chime(739.99, 33, 109, .044)
        chime(880, 67, 114, .045)
        chime(1174.66, 101, 133, .047)
        break
      case 'danger':
        brush(2350, 900, 0, 32, .07)
        tone(570, 278, 0, 89, .067, 3)
        tone(855, 417, 2, 58, .025)
        break
      case 'undo':
        brush(3100, 960, 0, 81, .085, 12)
        tone(1040, 740, 0, 46, .042, 8)
        tone(740, 490, 35, 61, .05)
        break
    }
  }

  function mute() {
    if (!voices.size) return suspendIfIdle()
    const now = context.currentTime
    for (const [source, envelope] of voices) {
      const gain = envelope.gain
      const current = gain.value
      gain.cancelScheduledValues(now)
      gain.setValueAtTime(current, now)
      gain.linearRampToValueAtTime(0, now + .004)
      source.stop(now + .004)
    }
  }

  return { context, play, mute, wake, suspendIfIdle }
}

function prepareAudio() {
  if (synth && synth.context.state !== 'closed') return synth
  const session = (navigator as Navigator & { audioSession?: { type: string } }).audioSession
  if (session) session.type = 'ambient'
  synth = createSynth(new AudioContext({ latencyHint: 'interactive' }))
  return synth
}

// Android 首次创建音频上下文可能阻塞点击。在首页空闲时静默准备，解锁仍交给用户手势。
export function preloadFeedback() {
  if (!window.requestIdleCallback || !window.AudioContext || !soundEnabled()) return
  const idle = window.requestIdleCallback(() => {
    if (document.hidden || !soundEnabled() || synth) return
    try {
      prepareAudio().suspendIfIdle()
    } catch { /* WebView 要求手势时，由首次交互重新初始化。 */ }
  })
  return () => window.cancelIdleCallback(idle)
}

export function suspendHiddenFeedback() {
  if (!document.hidden) return
  requestId++
  synth?.suspendIfIdle()
}

export async function warmFeedback() {
  if (document.hidden || !soundEnabled() || !window.AudioContext || navigator.userActivation?.isActive === false) return
  try {
    await prepareAudio().wake(true)
  } catch { /* Retry on the next interaction. */ }
}

async function playSound(kind: Feedback) {
  if (document.hidden || !soundEnabled() || !window.AudioContext) return
  const id = ++requestId
  try {
    const engine = prepareAudio()
    const pending = engine.wake()
    if (pending) {
      const requested = performance.now()
      await pending
      // Never replay a queue of old taps after an audio interruption.
      if (id !== requestId || performance.now() - requested > 120 || !soundEnabled()) return
    }
    if (engine.context.state === 'running') engine.play(kind)
  } catch { /* Audio output is optional. */ }
}

let lastTick = -Infinity
export function wheelTick() {
  const now = performance.now()
  if (now - lastTick < 75 || !Capacitor.isNativePlatform() || !hapticsEnabled()) return
  lastTick = now
  void Haptics.vibrate({ duration: 9 }).catch(() => {})
}

export function triggerFeedback(kind: Feedback) {
  if (kind !== 'danger' && Capacitor.isNativePlatform() && hapticsEnabled()) {
    const pulse = kind === 'success' || kind === 'income' ? Haptics.notification({ type: NotificationType.Success })
      : Haptics.impact({ style: ImpactStyle.Light })
    void pulse.catch(() => {})
  }
  void playSound(kind)
}
