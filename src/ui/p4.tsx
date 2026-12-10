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

export function RecordBurst() {
  const burst = 'M5 52 25 40 13 24 41 27 51 6 65 19 79 9 84 23 114 15 104 36 123 44 108 56 122 70 98 73 99 89 76 81 62 95 49 81 23 89 29 71 9 68 18 58Z'
  const plus = 'M60 28h11v11h12v11H71v12H60V50H48V39h12Z'
  const binding = 'M43 30h-7a4 4 0 0 0 0 8h3m4 5h-7a4 4 0 0 0 0 8h3m4 5h-7a4 4 0 0 0 0 8h3'
  return <svg className="nav-entry-burst" viewBox="0 0 132 104" aria-hidden="true" focusable="false">
    <defs>
      <pattern id="nav-entry-dots" width="5" height="5" patternUnits="userSpaceOnUse">
        <circle cx="2" cy="2" r="1" fill="#a56800" opacity=".36" />
      </pattern>
    </defs>
    <path d={burst} transform="translate(6 5)" fill="var(--nav-entry-accent)" stroke="var(--ink)" strokeWidth="4" strokeLinejoin="round" />
    <path d={burst} fill="none" stroke="var(--surface)" strokeWidth="7" strokeLinejoin="round" />
    <path d={burst} fill="var(--yellow)" />
    <path d={burst} fill="url(#nav-entry-dots)" stroke="var(--ink)" strokeWidth="3.5" strokeLinejoin="round" />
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
    <path d="m26 10 3 8 8 3-8 3-3 8-3-8-8-3 8-3Z" fill="var(--surface)" stroke="var(--ink)" strokeWidth="2" strokeLinejoin="round" />
    <path d="m97 3 5 1-7 12Zm8 7 6-3 2 5-12 6Z" fill="var(--yellow)" stroke="var(--ink)" strokeWidth="1.8" strokeLinejoin="round" />
  </svg>
}
