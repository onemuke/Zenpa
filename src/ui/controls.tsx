import { refreshMotionVisibility, watchSheet } from './use-motion-visibility'
import { Icon } from './icons'
import { EmptyArt, type EmptyArtProps } from './EmptyArt'
import { m, type Variants, usePresence, usePresenceData } from 'motion/react'
import { createContext, useCallback, useLayoutEffect, useId, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { useBackHandler } from '../native/back-stack'

import { editorMotion, motionSpring, sheetMotion, useAnimationPreference } from './animation'

// 保持传给缓存子树的事件引用稳定，触发时读取最近一次提交的状态。
export function useEventCallback<Args extends unknown[]>(handler: (...args: Args) => void) {
  const latest = useRef(handler)
  useLayoutEffect(() => { latest.current = handler })
  return useCallback((...args: Args) => latest.current(...args), [])
}

export function useAction() {
  const pending = useRef(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  async function run(action: () => Promise<unknown>) {
    if (pending.current) return
    pending.current = true
    setBusy(true)
    setError('')
    try { await action() }
    catch (cause) { setError(errorText(cause)) }
    finally {
      pending.current = false
      setBusy(false)
    }
  }
  return { busy, error, run, clearError: () => setError('') }
}

export function errorText(cause: unknown) {
  const error = cause as Error | undefined
  const messages: Record<string, string> = {
    QuotaExceededError: '设备存储空间不足，请清理空间后重试',
    DatabaseClosedError: '本地账本暂时关闭，请重新打开应用后重试',
    SecurityError: '当前环境无法访问本地数据，请检查存储权限',
    UnknownError: '暂时无法读写本地数据，请重新打开应用后重试',
  }
  if (error?.name && messages[error.name]) return messages[error.name]
  return error?.message || '操作未完成，请重试'
}

export function SubHeader({ title, back, action, children, backLabel = '我的' }: {
  title: string; back: () => void; action?: ReactNode; children?: ReactNode; backLabel?: string
}) {
  return <header className="detail-toolbar profile-toolbar" aria-label={title}>
    <button type="button" className="icon-button ledger-back-button" aria-label={'返回' + backLabel} onClick={back}>
      <Icon name="arrow-left" size={20} />
    </button>
    {children ?? <h1 className="sub-header-title">{title}</h1>}
    {action}
  </header>
}

export function Empty({ title, hint, children, ...illustration }: EmptyArtProps & {
  title: string; hint?: string; children?: ReactNode
}) {
  return <div className="empty">
    <span className="empty-art"><EmptyArt {...illustration} /></span>
    <p>{title}</p>
    {hint && <small className="empty-hint">{hint}</small>}
    {children}
  </div>
}

export const BillToastTarget = createContext<((node: HTMLDivElement | null) => void) | null>(null)

export function Sheet({ title, close, confirm, onBack, children, headingAction, busy, variants, compact = false, fullHeight = false, headless = false }: {
  title: string; close: () => void; confirm?: () => void; onBack?: () => boolean; children: ReactNode; headingAction?: ReactNode
  busy?: boolean; compact?: boolean; fullHeight?: boolean; headless?: boolean; variants?: Variants
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const headingId = useId()
  const [present, safeToRemove] = usePresence()
  const settlement = usePresenceData()
  const posting = !present && settlement
  const { reduced } = useAnimationPreference()
  function back() {
    if (!busy && !onBack?.()) close()
  }
  useBackHandler(present, back)
  const finishExit = useCallback(() => {
    if (dialog.current?.open) dialog.current.close()
    safeToRemove?.()
  }, [safeToRemove])
  useLayoutEffect(() => {
    const element = dialog.current
    if (!element) return
    const viewport = window.visualViewport
    const root = document.documentElement
    let focusFrame = 0
    const fit = () => {
      const occluded = viewport ? window.innerHeight - viewport.height : 0
      const webKeyboard = !root.hasAttribute('data-android') && viewport?.scale === 1 && occluded > 100
      const keyboard = root.hasAttribute('data-native-keyboard') || webKeyboard
      element.style.setProperty('--sheet-keyboard-inset', webKeyboard ? Math.max(0, occluded - viewport.offsetTop) + 'px' : '0px')
      if (webKeyboard) element.style.setProperty('--sheet-visible-height', viewport.height + 'px')
      else element.style.removeProperty('--sheet-visible-height')
      element.toggleAttribute('data-keyboard', keyboard)
    }
    const keepFieldVisible = () => {
      cancelAnimationFrame(focusFrame)
      if (!element.hasAttribute('data-keyboard')) return
      focusFrame = requestAnimationFrame(() => {
        const field = document.activeElement
        if (field instanceof HTMLElement && element.contains(field) &&
            field.matches('input:not([readonly]), textarea, [contenteditable="true"]') && field.closest('.sheet-scroll, .editor-form, .editor-amount-panel')) {
          field.scrollIntoView({ block: 'nearest', inline: 'nearest' })
        }
      })
    }
    const resize = () => { fit(); keepFieldVisible() }
    if (!element.open) element.showModal()
    resize()
    viewport?.addEventListener('resize', resize)
    viewport?.addEventListener('scroll', fit)
    window.addEventListener('zenpa:insets', resize)
    element.addEventListener('focusin', keepFieldVisible)
    return () => {
      cancelAnimationFrame(focusFrame)
      viewport?.removeEventListener('resize', resize)
      viewport?.removeEventListener('scroll', fit)
      window.removeEventListener('zenpa:insets', resize)
      element.removeEventListener('focusin', keepFieldVisible)
      if (element.open) element.close()
    }
  }, [])
  useLayoutEffect(() => {
    const element = dialog.current
    if (present && element?.open) return watchSheet(element)
  }, [present])
  useLayoutEffect(() => {
    if (present) return
    const element = dialog.current
    // 原生模态会锁住整个页面，保存后立即释放，退场画面由 CSS 保留。
    if (posting && element?.open) element.close()
    if (reduced || (!posting && !element?.open)) finishExit()
  }, [finishExit, present, posting, reduced])

  const showHeading = !fullHeight && !headless
  const className = ['sheet', fullHeight ? 'full-sheet' : compact ? 'compact-sheet' : '', headless ? 'headless-sheet' : ''].filter(Boolean).join(' ')

  return (
    <m.dialog ref={dialog} className={className}
      aria-labelledby={showHeading ? headingId : undefined} aria-label={showHeading ? undefined : title} aria-modal="true"
      inert={!present} data-settlement={posting || undefined}
      data-sheet-state={present ? 'open' : 'closing'} variants={reduced ? sheetMotion : variants ?? (fullHeight ? editorMotion : sheetMotion)} initial={reduced ? false : 'enter'}
      animate={present || reduced ? 'open' : posting === 'burst' && fullHeight ? 'posted' : 'closing'}
      transition={reduced ? { duration: 0 } : motionSpring}
      onAnimationComplete={state => {
        if (present && state === 'open') refreshMotionVisibility()
        if (!present && (state === 'closing' || state === 'posted')) finishExit()
      }}
      onCancel={event => { event.preventDefault(); if (present) back() }}
      onClick={event => { if (event.target === event.currentTarget && present && !busy) close() }}>
      <div className="sheet-surface" inert={!present}>
        {showHeading && <header className={confirm ? 'sheet-heading date-heading' : 'sheet-heading'}>
          {confirm && <button type="button" onClick={close}>取消</button>}
          <h2 id={headingId}>{title}</h2>
          {headingAction}
          {confirm ? <button type="button" className="primary-button" onClick={confirm}>确定</button> : <button type="button" className="icon-button" aria-label="关闭" disabled={busy} onClick={close}>
            <Icon name="close" size={21} />
          </button>}
        </header>}
        {children}
      </div>
    </m.dialog>
  )
}

export function Confirm({ title, description, actionLabel, close, action }: {
  title: string; description: ReactNode; actionLabel: string; close: () => void; action: () => Promise<unknown>
}) {
  const task = useAction()
  return (
    <Sheet title={title} close={close} busy={task.busy} compact>
      <div className="sheet-scroll confirm-body">
        <p>{description}</p>
        {task.error && <p className="form-error" role="alert">{task.error}</p>}
      </div>
      <footer className="sheet-footer">
        <button type="button" className="secondary-button" onClick={close} disabled={task.busy}>返回</button>
        <button type="button" className="danger-button" disabled={task.busy} onClick={() => void task.run(async () => {
          await action()
          close()
        })}>{task.busy ? '处理中…' : actionLabel}</button>
      </footer>
    </Sheet>
  )
}
