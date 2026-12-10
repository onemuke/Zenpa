import type { ReactNode } from 'react'
import { MonthControl } from './controls'
import { Icon } from './icons'

export function LedgerBackButton({ back }: { back: () => void }) {
  return <button type="button" className="icon-button ledger-back-button" aria-label="返回明细" onClick={back}>
    <Icon name="arrow-left" size={20} />
  </button>
}

export function LedgerMonthHeader({ title, month, onMonth, back }: {
  title: string; month: string; onMonth: (value: string) => void; back: () => void
}) {
  return <header className="p4-month-hero">
    <P4HeroTitle title={title}><LedgerBackButton back={back} /></P4HeroTitle>
    <div className="p4-month-toolbar"><MonthControl month={month} onChange={onMonth} /></div>
  </header>
}

export function P4HeroTitle({ title, children }: { title: string; children?: ReactNode }) {
  return <div className="p4-page-hero">
    <h1 className="p4-hero-title">
      <span aria-hidden="true" className="p4-title-outline">{title}</span>
      <span className="p4-title-face">{title}</span>
      <Spark className="p4-title-spark" />
    </h1>
    {children}
  </div>
}

export function Television({ children, tuning = false }: { children: ReactNode; tuning?: boolean }) {
  return <span className={tuning ? 'retro-tv retro-tv-tuning' : 'retro-tv'}>
    <svg viewBox="0 0 48 48" preserveAspectRatio="none" aria-hidden="true" focusable="false">
      <g fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round">
        <path d="M24 13 14 4m10 9 9-11M11 43l-2 4m27-4 2 4" />
        <path fill="currentColor" d="M3 16q0-4 5-4h32q5 0 5 5v21q0 5-5 5H8q-5 0-5-5Z" />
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
