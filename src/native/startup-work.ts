// 原生同步只在首次启动时错峰。若用户立即切到后台，先提交最新状态。
export function scheduleInitialSync(delay: number, sync: () => void) {
  if (document.hidden) return sync()
  const timer = window.setTimeout(run, delay)
  function cancel() {
    window.clearTimeout(timer)
    document.removeEventListener('visibilitychange', run)
  }
  function run() {
    cancel()
    sync()
  }
  document.addEventListener('visibilitychange', run)
  return cancel
}

// 首页只预取记账入口。跳过开屏时沿用首个空闲帧准备音效，避免在第一次点击中创建。
export function schedulePreloads(editor: () => Promise<unknown>, audio?: () => void) {
  if (!window.requestIdleCallback) return
  let notBefore = performance.now()
  let timer: number | undefined
  let idle: number | undefined
  let stopped = false
  let busy = false
  const tasks = audio ? [audio, editor] : [editor]
  const events = ['pointerdown', 'pointerup', 'keydown', 'scroll'] as const

  function cancel() {
    window.clearTimeout(timer)
    if (idle !== undefined) window.cancelIdleCallback(idle)
    idle = undefined
  }
  function stop() {
    stopped = true
    cancel()
    for (const event of events) window.removeEventListener(event, pause, true)
    document.removeEventListener('visibilitychange', pause)
  }
  function schedule() {
    cancel()
    if (stopped || busy || document.hidden) return
    timer = window.setTimeout(() => {
      idle = window.requestIdleCallback(next)
    }, Math.max(0, notBefore - performance.now()))
  }
  function pause(event: Event) {
    notBefore = Math.max(notBefore, performance.now() + 300)
    if (event.type === 'visibilitychange') schedule()
  }
  async function next() {
    idle = undefined
    if (stopped || document.hidden) return
    if (performance.now() < notBefore) return schedule()
    busy = true
    const task = tasks.shift()!
    try { await task() } catch { /* 加载失败时由实际入口重试。 */ }
    busy = false
    if (stopped) return
    if (!tasks.length) return stop()
    notBefore = Math.max(notBefore, performance.now() + 50)
    schedule()
  }
  for (const event of events) window.addEventListener(event, pause, { capture: true, passive: true })
  document.addEventListener('visibilitychange', pause)
  schedule()
  return stop
}
