import { useId, type ReactNode } from 'react'
import { LayoutGroup, m } from 'motion/react'
import { motionSpring, useAnimationPreference } from './animation'
import { monthLabel, shiftMonth } from '../data/format'
import { MonthControl } from './controls'
import { Icon } from './icons'

export function LedgerBackButton({ back }: { back: () => void }) {
  return <button type="button" className="icon-button ledger-back-button" aria-label="返回" onClick={back}>
    <Icon name="arrow-left" size={20} />
  </button>
}

export function SwitchTabs<T extends string>({ label, options, value, onChange }: {
  label: string; options: Record<T, string>; value: T; onChange: (key: T) => void
}) {
  const { reduced } = useAnimationPreference()
  const id = useId()
  return <LayoutGroup id={id}><div className="segmented switch-tabs" role="group" aria-label={label}>
    {(Object.keys(options) as T[]).map(key => <button type="button" key={key}
      aria-pressed={key === value} onClick={() => onChange(key)}>
      {key === value && <m.span className="switch-tab-active" aria-hidden="true"
        layoutId={reduced ? undefined : 'active-view'} transition={motionSpring} />}
      {options[key]}
    </button>)}
  </div></LayoutGroup>
}

export function MonthPicker({ month, onMonth }: { month: string; onMonth: (value: string) => void }) {
  return <MonthControl month={month} onChange={onMonth} trigger={show => <div className="subscription-month-picker">
    <button type="button" aria-label="上个月" disabled={month === '0001-01'} onClick={() => onMonth(shiftMonth(month, -1))}>
      <Icon name="caret-left" size={19} />
    </button>
    <button className="subscription-month-label" type="button" aria-label={'选择月份，当前 ' + monthLabel(month)} onClick={show}>
      <span>{month.slice(0, 4)}年</span><strong key={month}>{month.slice(5)}</strong>月
    </button>
    <button type="button" aria-label="下个月" disabled={month === '9999-12'} onClick={() => onMonth(shiftMonth(month, 1))}>
      <Icon name="caret-right" size={19} />
    </button>
  </div>} />
}

export function MonthToolbar({ month, onMonth, back, children }: {
  month: string; onMonth: (value: string) => void; back: () => void; children: ReactNode
}) {
  return <header className="detail-toolbar">
    <LedgerBackButton back={back} />
    <MonthPicker month={month} onMonth={onMonth} />
    {children}
  </header>
}

export function P4HeroTitle({ title, children }: { title: string; children?: ReactNode }) {
  return <div className="p4-page-hero">
    <h1 className="p4-hero-title">
      <span aria-hidden="true" className="p4-title-outline">{title}</span>
      <span className="p4-title-face" data-text={title}>{title}</span>
      <Spark className="p4-title-spark" />
    </h1>
    {children}
  </div>
}

export function Television({ children, tuning = false }: { children: ReactNode; tuning?: boolean }) {
  return <span className={tuning ? 'retro-tv retro-tv-tuning' : 'retro-tv'}>
    <svg viewBox="0 0 48 48" preserveAspectRatio="none" aria-hidden="true" focusable="false">
      <g fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round">
        <path d="M22 13 15 4m7 9L31 3M11 42l-2 4m27-4 2 4" />
        <circle cx="15" cy="4" r="1" /><circle cx="31" cy="3" r="1" />
        <path fill="#ff2185" d="M3 37 7 44H41L47 39V18L41 12Z" />
        <path fill="currentColor" d="M2 18 7 12H39L44 17V36L39 41H6L2 37Z" />
        <path stroke="#00e8ed" strokeWidth="1.5" d="M3 32V18L8 13H35" />
      </g>
      {tuning && <g fill="var(--yellow)" stroke="var(--yellow)" strokeWidth="1" strokeLinecap="round">
        <circle cx="39" cy="21" r="1.7" /><circle cx="39" cy="27" r="1.7" />
        <path d="M37.5 33h3m-3 3h3" />
      </g>}
    </svg>
    <span className="retro-screen">{children}</span>
  </span>
}

export function Spark({ className }: { className?: string }) {
  return <svg className={className} viewBox="0 0 24 24" aria-hidden="true" focusable="false">
    <path d="M12 1.5 14.9 9 22.5 12 14.9 15 12 22.5 9.1 15 1.5 12 9.1 9Z"
      fill="currentColor" stroke="var(--ink)" strokeWidth="1.7" strokeLinejoin="round" />
  </svg>
}

export function Impact({ className }: { className: string }) {
  return <svg className={className} viewBox="0 0 90 77" aria-hidden="true" focusable="false">
    <path className="impact-shadow" d="m8 21 23-2L45 3l15 14 19-2-4 22 11 13-22 5-9 16-18-8-23 4 2-21L3 34Z"
      transform="translate(3 4)" />
    <path className="impact-face" d="m8 21 23-2L45 3l15 14 19-2-4 22 11 13-22 5-9 16-18-8-23 4 2-21L3 34Z" />
    <path className="impact-rays" d="m69 12 3-10 4 1-4 9m7 0 8-7 3 4-10 5" />
  </svg>
}

export function RecordIcon() {
  const plus = 'M60 28h11v11h12v11H71v12H60V50H48V39h12Z'
  const binding = 'M43 30h-7a4 4 0 0 0 0 8h3m4 5h-7a4 4 0 0 0 0 8h3m4 5h-7a4 4 0 0 0 0 8h3'
  return <svg className="nav-entry-icon" viewBox="0 0 132 104" aria-hidden="true" focusable="false">
    <g transform="rotate(-11 65 50)" stroke="var(--ink)" strokeLinejoin="round">
      <rect x="43" y="28" width="52" height="50" rx="7" fill="var(--ink)" stroke="var(--surface)" strokeWidth="7" />
      <rect x="43" y="28" width="52" height="50" rx="7" fill="var(--ink)" strokeWidth="2.5" />
      <rect x="39" y="25" width="53" height="49" rx="7" fill="var(--surface)" strokeWidth="3" />
      <rect x="38" y="20" width="51" height="47" rx="6" fill="#ffd020" strokeWidth="3.5" />
      <path d="M48 25h32" fill="none" stroke="var(--yellow-soft)" strokeWidth="2" strokeLinecap="round" />
      <path d={plus} transform="translate(2 2)" fill="var(--ink)" strokeWidth="3" />
      <path d={plus} fill="var(--surface)" strokeWidth="3" />
      <g fill="none" strokeLinecap="round">
        <path d={binding} stroke="var(--surface)" strokeWidth="6" />
        <path d={binding} strokeWidth="3" />
      </g>
    </g>
  </svg>
}
