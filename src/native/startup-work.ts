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

type Preload = () => Promise<unknown>

// 按需打开页面不经过此队列。预加载每次只做一件事，异步任务结束后再让出几帧。
export function schedulePreloads(editor: Preload, background: Preload[]) {
  if (!window.requestIdleCallback) return
  const tasks = [editor, ...background]
  const start = performance.now()
  let index = 0
  let timer: number | undefined
  let idle: number | undefined
  let stopped = false
  let busy = false
  // Android 先给音效留出空闲帧，再准备记账。Web 只预加载记账入口。
  let notBefore = start + (background.length ? 50 : 0)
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
    try { await tasks[index++]() } catch { /* 加载失败时由实际入口重试。 */ }
    busy = false
    if (stopped) return
    if (index === tasks.length) stop()
    else {
      // 预留小组件与通知的首次同步窗口，再逐个加载低优先级资源。
      notBefore = Math.max(notBefore, start + 500, performance.now() + 50)
      schedule()
    }
  }
  for (const event of events) window.addEventListener(event, pause, { capture: true, passive: true })
  document.addEventListener('visibilitychange', pause)
  schedule()
  return stop
}
