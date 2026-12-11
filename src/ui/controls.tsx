import { Icon } from './icons'
import { P4HeroTitle } from './p4'
import { LayoutGroup, m, usePresence } from 'motion/react'
import { useCallback, useEffect, useLayoutEffect, useId, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { billTypes, billTypeLabels } from '../data/model'
import type { BillType } from '../data/model'
import { monthLabel, shiftMonth } from '../data/format'
import { useBackHandler } from '../native/back-stack'

import { DialogPresence, motionSpring, sheetMotion, useAnimationPreference } from './animation'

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
    QuotaExceededError: '浏览器储存空间不足，请释放空间后重试',
    DatabaseClosedError: '本地账本已关闭，请刷新页面后重试',
    SecurityError: '当前浏览器无法访问本地储存，请检查浏览器设置',
    UnknownError: '浏览器暂时无法读写本地储存，请刷新页面后重试',
  }
  if (error?.name && messages[error.name]) return messages[error.name]
  return error?.message || '操作未完成，请重试'
}

export function SubHeader({ title, back, action, backLabel = '我的' }: {
  title: string; back: () => void; action?: ReactNode; backLabel?: string
}) {
  return <header className="p4-sub-hero">
    <P4HeroTitle title={title}>
      <button type="button" className="icon-button ledger-back-button" aria-label={'返回' + backLabel} onClick={back}>
        <Icon name="arrow-left" size={20} />
      </button>
      {action && <div className="p4-sub-action">{action}</div>}
    </P4HeroTitle>
  </header>
}

export function MonthControl({ month, onChange, trigger }: {
  month: string; onChange: (value: string) => void; trigger?: (open: () => void) => ReactNode
}) {
  const [year, setYear] = useState<string>()
  const validYear = !!year && /^\d{1,4}$/.test(year) && Number(year) >= 1
  const open = () => setYear(String(Number(month.slice(0, 4))))
  return (
    <>
      {trigger ? trigger(open) : <div className="month-control">
        <button type="button" aria-label="上个月" disabled={month === '0001-01'} onClick={() => onChange(shiftMonth(month, -1))}><Icon name="caret-left" size={18} /></button>
        <button type="button" className="month-picker" aria-label={'选择月份，当前 ' + monthLabel(month)}
          onClick={open}>
          <Icon name="calendar" size={17} />{monthLabel(month)}
        </button>
        <button type="button" aria-label="下个月" disabled={month === '9999-12'} onClick={() => onChange(shiftMonth(month, 1))}><Icon name="caret-right" size={18} /></button>
      </div>}
      <DialogPresence>{year !== undefined && <Sheet key="month" title="选择月份" compact close={() => setYear(undefined)}>
        <div className="sheet-scroll">
          <div className="year-control">
            <button type="button" className="icon-button" aria-label="上一年" disabled={!validYear || Number(year) <= 1}
              onClick={() => setYear(String(Number(year) - 1))}><Icon name="caret-left" size={20} /></button>
            <label className="field"><input aria-label="年份" value={year} inputMode="numeric" maxLength={4}
              onChange={event => setYear(event.currentTarget.value.replace(/\D/g, ''))} /></label>
            <button type="button" className="icon-button" aria-label="下一年" disabled={!validYear || Number(year) >= 9999}
              onClick={() => setYear(String(Number(year) + 1))}><Icon name="caret-right" size={20} /></button>
          </div>
          <div className="month-grid">
            {Array.from({ length: 12 }, (_, index) => {
              const value = year.padStart(4, '0') + '-' + String(index + 1).padStart(2, '0')
              return <button type="button" className={value === month ? 'primary-button' : 'secondary-button'}
                key={index} aria-pressed={value === month} disabled={!validYear}
                onClick={() => { onChange(value); setYear(undefined) }}>{index + 1}月</button>
            })}
          </div>
        </div>
      </Sheet>}</DialogPresence>
    </>
  )
}

export function TypeSwitch({ value, onChange, all = false, locked = false }: {
  value: BillType | 'all'; onChange: (value: BillType | 'all') => void; all?: boolean; locked?: boolean
}) {
  const groupId = useId()
  const { reduced } = useAnimationPreference()
  const options = all ? (['all', ...billTypes] as const) : billTypes
  return (
    <LayoutGroup id={groupId}><div className="segmented type-switch" role="group" aria-label="收支类型">
      {options.map(type => (
        <button type="button" key={type} aria-pressed={type === value} disabled={locked && type !== value}
          onClick={() => onChange(type)}>
          {type === value && <m.span className="segmented-indicator" layoutId={reduced ? undefined : 'selected'}
            transition={motionSpring} aria-hidden="true" />}
          <span>{type === 'all' ? '全部' : billTypeLabels[type]}</span>
        </button>
      ))}
    </div></LayoutGroup>
  )
}

export function Select({ children, ...props }: React.SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <span className="select-field">
      <select {...props}>{children}</select>
      <Icon name="caret-down" size={15} />
    </span>
  )
}

export function Empty({ icon, title, children }: { icon: ReactNode; title: string; children?: ReactNode }) {
  return <div className="empty"><span className="empty-icon">{icon}</span><p>{title}</p>{children}</div>
}

export function Sheet({ title, close, onBack, children, busy, compact = false, fullHeight = false }: {
  title: string; close: () => void; onBack?: () => boolean; children: ReactNode
  busy?: boolean; compact?: boolean; fullHeight?: boolean
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const headingId = useId()
  const [present, safeToRemove] = usePresence()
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
            field.matches('input:not([readonly]), textarea, [contenteditable="true"]') && field.closest('.sheet-scroll, .editor-form')) {
          field.scrollIntoView({ block: 'nearest', inline: 'nearest' })
        }
      })
    }
    const resize = () => { fit(); keepFieldVisible() }
    if (!element.open) element.showModal()
    resize()
    viewport?.addEventListener('resize', resize)
    viewport?.addEventListener('scroll', fit)
    window.addEventListener('bookie:insets', resize)
    element.addEventListener('focusin', keepFieldVisible)
    return () => {
      cancelAnimationFrame(focusFrame)
      viewport?.removeEventListener('resize', resize)
      viewport?.removeEventListener('scroll', fit)
      window.removeEventListener('bookie:insets', resize)
      element.removeEventListener('focusin', keepFieldVisible)
      if (element.open) element.close()
    }
  }, [])
  useEffect(() => {
    if (!present && reduced) finishExit()
  }, [finishExit, present, reduced])

  return (
    <m.dialog ref={dialog} className={fullHeight ? 'sheet full-sheet' : compact ? 'sheet compact-sheet' : 'sheet'}
      aria-labelledby={fullHeight ? undefined : headingId} aria-label={fullHeight ? title : undefined} aria-modal="true"
      data-sheet-state={present ? 'open' : 'closing'} variants={sheetMotion} initial={reduced ? false : 'enter'}
      animate={present || reduced ? 'open' : 'closing'}
      transition={reduced ? { duration: 0 } : motionSpring}
      onAnimationComplete={state => { if (!present && state === 'closing') finishExit() }}
      onCancel={event => { event.preventDefault(); if (present) back() }}
      onClick={event => { if (event.target === event.currentTarget && present && !busy) close() }}>
      <div className="sheet-surface" inert={!present}>
        {!fullHeight && <header className="sheet-heading">
          <h2 id={headingId}>{title}</h2>
          <button type="button" className="icon-button" aria-label="关闭" disabled={busy} onClick={close}>
            <Icon name="close" size={21} />
          </button>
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
