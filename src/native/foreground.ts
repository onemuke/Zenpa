// 切后台时撤销唤醒，返回后仍按原截止时间处理过期的提示。
export function foregroundTimeout(run: () => void, delay: number) {
  const due = Date.now() + delay
  let timer: number | undefined
  function cancel() {
    window.clearTimeout(timer)
    document.removeEventListener('visibilitychange', schedule)
  }
  function schedule() {
    window.clearTimeout(timer)
    if (document.hidden) return
    timer = window.setTimeout(() => {
      cancel()
      run()
    }, Math.max(0, Math.min(delay, due - Date.now())))
  }
  document.addEventListener('visibilitychange', schedule)
  schedule()
  return cancel
}

// 长按不能跨越切后台、锁屏或组件卸载。
export function cancelOnHide(cancel: () => void) {
  const hide = () => { if (document.hidden) cancel() }
  document.addEventListener('visibilitychange', hide)
  return () => {
    document.removeEventListener('visibilitychange', hide)
    cancel()
  }
}
