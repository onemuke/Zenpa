import { useCallback, useEffect, useId, useMemo, useRef, useState, type CSSProperties } from 'react'
import { budgetUsage, monthlySpending } from '../data/budgets'
import { emptyFilters, queryBills } from '../data/bill-query'
import { amountText, money, monthLabel, summarize } from '../data/format'
import type { Bill, MonthlyReminder, Snapshot } from '../data/model'
import { BillDay, type LedgerActions } from '../ui/BillDay'
import { Empty, MonthControl, useAction } from '../ui/controls'
import { FeatureIcon, Icon } from '../ui/icons'
import { P4HeroTitle, Television } from '../ui/p4'
import { useMonthPull } from '../ui/use-month-pull'
import { useRepository } from '../ui/RepositoryProvider'

const shortcuts = [
  { id: 'statements', label: '账单' },
  { id: 'statistics', label: '图表' },
  { id: 'budgets', label: '预算' },
  { id: 'calendar', label: '日历' },
] as const

const summaryCards = [
  { type: 'income', label: '收入' },
  { type: 'expense', label: '支出' },
] as const

const INCOME_PANEL = 'M 9 18 L 194 18 L 178 96 L 17 104 Z'
const EXPENSE_PANEL = 'M 184 13 L 360 4 L 347 104 L 156 108 L 169 75 L 157 62 L 175 47 Z'
const IMPACT_OUTER = 'M 184 55 L 191 79 L 206 66 L 197 84 L 215 91 L 195 95 L 201 107 L 188 99 L 183 121 L 178 99 L 164 106 L 172 93 L 152 89 L 173 83 L 163 64 L 179 78 Z'
const IMPACT_MID = 'M 184 63 L 189 81 L 200 72 L 194 85 L 207 90 L 193 93 L 197 102 L 187 96 L 183 112 L 180 96 L 170 101 L 175 92 L 161 89 L 176 84 L 169 71 L 180 80 Z'
const IMPACT_CORE = 'M 184 74 L 187 84 L 194 80 L 190 87 L 198 90 L 189 91 L 191 96 L 186 93 L 183 101 L 181 93 L 176 95 L 178 91 L 172 89 L 179 86 L 176 79 L 182 84 Z'

function LedgerSummaryArt() {
  const uid = useId().replace(/:/g, '')
  const incomeClip = `${uid}-inc-clip`
  const expenseClip = `${uid}-exp-clip`
  const houndstooth = `${uid}-hound`
  const stripes = `${uid}-stripes`
  const creamDots = `${uid}-cdots`
  const goldDots = `${uid}-gdots`
  const creamGrad = `${uid}-cgrad`
  const yellowGrad = `${uid}-ygrad`
  const creamMask = `${uid}-cmask`
  const goldMask = `${uid}-gmask`
  const maskCreamGrad = `${uid}-mcgrad`
  const maskTrGrad = `${uid}-mtrgrad`
  const maskBlGrad = `${uid}-mblgrad`

  return <svg className="ledger-summary-art" viewBox="0 0 368 116" aria-hidden="true" focusable="false">
    <defs>
      <clipPath id={incomeClip}><path d={INCOME_PANEL} /></clipPath>
      <clipPath id={expenseClip}><path d={EXPENSE_PANEL} /></clipPath>

      <linearGradient id={creamGrad} x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stopColor="#fffdf0" />
        <stop offset="100%" stopColor="#fdf2ca" />
      </linearGradient>
      <linearGradient id={yellowGrad} x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stopColor="#ffe500" />
        <stop offset="55%" stopColor="#ffe000" />
        <stop offset="100%" stopColor="#ffd100" />
      </linearGradient>

      <pattern id={houndstooth} width="12" height="12" y="3" patternUnits="userSpaceOnUse">
        <rect width="12" height="12" fill="#ffffff" />
        <path fill="#111111" d="M0 0H9L6 3V6H3L0 9ZM12 0V3L9 6H6ZM6 6V9L3 12H0Z" />
      </pattern>

      <pattern id={stripes} width="14" height="14" patternUnits="userSpaceOnUse" patternTransform="rotate(26)">
        <rect width="6.8" height="14" fill="#111111" />
      </pattern>

      <pattern id={creamDots} width="5.2" height="5.2" patternUnits="userSpaceOnUse" patternTransform="rotate(-10)">
        <circle cx="2.6" cy="2.6" r="1.25" fill="#d5bc80" />
      </pattern>

      <pattern id={goldDots} width="5.2" height="5.2" patternUnits="userSpaceOnUse" patternTransform="rotate(-10)">
        <circle cx="2.6" cy="2.6" r="1.45" fill="#e59300" />
      </pattern>

      <radialGradient id={maskCreamGrad} cx="20" cy="102" r="72" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stopColor="#ffffff" stopOpacity="0.82" />
        <stop offset="58%" stopColor="#ffffff" stopOpacity="0.34" />
        <stop offset="100%" stopColor="#ffffff" stopOpacity="0" />
      </radialGradient>
      <mask id={creamMask}><rect x="0" y="0" width="200" height="116" fill={`url(#${maskCreamGrad})`} /></mask>

      <radialGradient id={maskTrGrad} cx="350" cy="30" r="68" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stopColor="#ffffff" stopOpacity="0.9" />
        <stop offset="55%" stopColor="#ffffff" stopOpacity="0.4" />
        <stop offset="100%" stopColor="#ffffff" stopOpacity="0" />
      </radialGradient>
      <radialGradient id={maskBlGrad} cx="168" cy="86" r="66" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stopColor="#ffffff" stopOpacity="0.92" />
        <stop offset="55%" stopColor="#ffffff" stopOpacity="0.42" />
        <stop offset="100%" stopColor="#ffffff" stopOpacity="0" />
      </radialGradient>
      <mask id={goldMask}>
        <rect x="148" y="0" width="220" height="116" fill={`url(#${maskTrGrad})`} />
        <rect x="148" y="0" width="220" height="116" fill={`url(#${maskBlGrad})`} />
      </mask>
    </defs>

    {/* Left Plate: Income */}
    <g className="summary-income">
      <g clipPath={`url(#${incomeClip})`}>
        <rect x="4" y="12" width="196" height="98" fill={`url(#${creamGrad})`} />
        <rect x="4" y="12" width="196" height="98" fill={`url(#${creamDots})`} mask={`url(#${creamMask})`} />
        <path d="M 4 14 L 198 14 L 198 31 L 4 46 Z" fill={`url(#${houndstooth})`} />
      </g>
      <path d={INCOME_PANEL} fill="none" stroke="#111111" strokeWidth="6.4" strokeLinejoin="miter" strokeMiterlimit="6" />
    </g>
    {/* Right Plate: Expense */}
    <g className="summary-expense">
      <g clipPath={`url(#${expenseClip})`}>
        <rect x="148" y="0" width="220" height="114" fill={`url(#${yellowGrad})`} />
        <rect x="148" y="0" width="220" height="114" fill={`url(#${goldDots})`} mask={`url(#${goldMask})`} />
        <path d="M 178 10 L 365 0 L 364 24 L 175 34 Z" fill={`url(#${stripes})`} />

        <g transform="translate(274 96) rotate(-7.6)">
          <g className="summary-bars">
            <rect x="-112" y="-11.4" width="224" height="1.25" fill="#e62e2d" />
            <rect x="-112" y="-10.15" width="224" height="1.25" fill="#ff9d00" />
            <rect x="-112" y="-8.9" width="224" height="1.25" fill="#ffe000" />
            <rect x="-112" y="-7.65" width="224" height="1.25" fill="#24c96b" />
            <rect x="-112" y="-6.4" width="224" height="1.25" fill="#00b8f4" />
            <rect x="-112" y="-5.15" width="224" height="1.25" fill="#2d6bff" />
            <rect x="-112" y="-3.9" width="224" height="1.4" fill="#ffffff" />
            <rect x="-92" y="-2.5" width="26" height="16" fill="#ffffff" />
            <rect x="-66" y="-2.5" width="26" height="16" fill="#ffe000" />
            <rect x="-40" y="-2.5" width="26" height="16" fill="#00d2ff" />
            <rect x="-14" y="-2.5" width="26" height="16" fill="#2ce074" />
            <rect x="12" y="-2.5" width="26" height="16" fill="#ff3b9a" />
            <rect x="38" y="-2.5" width="26" height="16" fill="#ff3b30" />
            <rect x="64" y="-2.5" width="28" height="16" fill="#2d6bff" />
          </g>
        </g>
      </g>
      <path d={EXPENSE_PANEL} fill="none" stroke="#111111" strokeWidth="6.4" strokeLinejoin="miter" strokeMiterlimit="6" />
    </g>
    {/* Comic Impact Spark */}
    <g className="summary-impact">
      <path d={IMPACT_OUTER} fill="#111111" stroke="#111111" strokeWidth="1.5" strokeLinejoin="miter" strokeMiterlimit="8" />
      <path d={IMPACT_MID} fill="#ffd219" />
      <path d={IMPACT_CORE} fill="#fffbe2" />
    </g>
  </svg>
}

function LedgerDays({ bills, data, today, editBill, mask, actions }: {
  bills: Bill[]; data: Snapshot; today: string; editBill: (bill: Bill) => void; mask: boolean; actions: Omit<LedgerActions, 'openId' | 'setOpen'>
}) {
  const [openId, setOpen] = useState<string>()
  useEffect(() => {
    if (!openId) return
    const close = () => setOpen(undefined)
    const outside = (event: PointerEvent) => {
      if (event.target instanceof Element && !event.target.closest('[data-swipe-open]')) close()
    }
    window.addEventListener('scroll', close, { passive: true })
    document.addEventListener('pointerdown', outside)
    return () => { window.removeEventListener('scroll', close); document.removeEventListener('pointerdown', outside) }
  }, [openId])
  const [entrances] = useState(() => new Map(bills.slice(0, 8).map((bill, index) => [bill.id, index])))
  const days = new Map<string, Bill[]>()
  for (const bill of bills) {
    const day = days.get(bill.date)
    if (day) day.push(bill)
    else days.set(bill.date, [bill])
  }
  return <div className="ledger-days" aria-label="流水明细">
    {[...days].map(([date, records]) =>
      <BillDay key={date} date={date} bills={records} data={data} today={today} editBill={editBill}
        mask={mask} entrances={entrances} actions={{ ...actions, openId, setOpen }} />)}
  </div>
}

export function Ledger({ data, month, today, onMonth, newBill, editBill, shortcut, search, reminders, recordReminder, actions, chart, highlight }: {
  data: Snapshot; month: string; today: string; onMonth: (value: string) => void; newBill: (date?: string) => void
  editBill: (bill: Bill) => void; shortcut: (value: typeof shortcuts[number]['id'], button: HTMLButtonElement) => void
  actions: Omit<LedgerActions, 'openId' | 'setOpen'>; chart: (type: Bill['type']) => void
  highlight?: { id: string; sequence: number; totals: Bill['type'][] }
  search: () => void; reminders: MonthlyReminder[]; recordReminder: (row: MonthlyReminder) => void
}) {
  const page = useRef<HTMLDivElement>(null)
  const current = today.slice(0, 7)
  const latest = useMemo(() => data.bills.reduce((last, bill) => bill.date.slice(0, 7) > last ? bill.date.slice(0, 7) : last, current), [data.bills, current])
  const [tuning, setTuning] = useState<'up' | 'down'>()
  const tuneMonth = useCallback((value: string) => {
    if (value === month) return
    setTuning(value < month ? 'up' : 'down')
    onMonth(value)
  }, [month, onMonth])
  const pull = useMonthPull(page, month, latest, tuneMonth)
  const repository = useRepository()
  const maskTask = useAction()
  const reminderTask = useAction()
  const { maskAmounts } = data.settings.home
  const { results: monthBills } = useMemo(() => queryBills(data.bills, month, emptyFilters), [data.bills, month])
  const totals = summarize(monthBills)
  const spending = monthlySpending(monthBills, month)
  const overBudget = data.budgets.some(row => row.month === month && budgetUsage(row, spending).over)

  return <div className="ledger-page" ref={page} data-tuning={tuning}>
    <header className="ledger-hero">
      <P4HeroTitle title="明细">
        <MonthControl month={month} onChange={tuneMonth} trigger={open =>
          <button type="button" className="ledger-month" data-armed={pull?.armed}
            style={{ '--scan': (pull?.reveal ?? 0) / 50 } as CSSProperties} aria-label={'选择月份，当前 ' + monthLabel(month)} onClick={open}>
            <Television key={month} tuning>
              <span>{Number(month.slice(0, 4))}年</span>
              <strong>{Number(month.slice(5))}月 <Icon name="caret-down" size={11} /></strong>
            </Television>
          </button>} />
        {month !== current && <button type="button" className="ledger-current-month" aria-label="回本月" onClick={() => tuneMonth(current)}>今</button>}
        <div className="ledger-tools">
          <button type="button" className="icon-button" aria-label="搜索账单" onClick={search}><Icon name="search" size={22} /></button>
          <button type="button" className="icon-button" aria-label={maskAmounts ? '显示金额' : '隐藏金额'}
            disabled={maskTask.busy} onClick={() => void maskTask.run(() => repository.saveHome({ maskAmounts: !maskAmounts }))}>
            <Icon name={maskAmounts ? 'hide' : 'show'} size={22} />
          </button>
        </div>
      </P4HeroTitle>
      <div className="ledger-summary">
        <LedgerSummaryArt />
        {summaryCards.map(({ type, label }) => {
          const amount = maskAmounts ? '••••' : amountText(totals[type], 2, true)
          const refreshed = highlight?.totals.includes(type)
          const digits = amount.replace(/[.,]/g, '').length
          const amountWidth = digits * .68 + (amount.length - digits) * .28 + .25
          return <button key={type} type="button" className={'ledger-total ledger-total-' + type}
            aria-label={'查看' + label + '图表'} onClick={() => chart(type)}>
            <span className="ledger-total-label">{label}</span>
            <span className="ledger-total-amount" key={refreshed ? highlight?.sequence : 0} data-refreshed={refreshed ? '' : undefined}
              style={{ '--amount-width': amountWidth } as CSSProperties}>{amount}</span>
          </button>
        })}
      </div>
      <nav className="ledger-shortcuts" aria-label="快捷入口">
        {shortcuts.map(({ id, label }) =>
          <button type="button" key={id} onClick={event => shortcut(id, event.currentTarget)}
            aria-label={id === 'budgets' && overBudget ? '预算，有超支' : undefined}>
            <span className="ledger-shortcut-icon">
              <FeatureIcon name={id} size={29} />
              {id === 'budgets' && overBudget && <i className="ledger-budget-dot" aria-hidden="true" />}
            </span>
            <span className="sticker-label">{label}</span>
          </button>)}
      </nav>
    </header>
    {maskTask.error && <p className="form-error" role="alert">{maskTask.error}</p>}
    {reminders.length > 0 && <section className="monthly-prompts" aria-label="到期日程">
      {reminders.map(row => <article className="card monthly-prompt" key={row.id} aria-label={row.title}>
        <div className="monthly-prompt-summary">
          <span className="monthly-prompt-icon"><Icon name="calendar" size={18} /></span>
          <div className="monthly-prompt-copy">
            <h2>{row.title}</h2>
            <small>每月 {row.dayOfMonth} 日{row.amountFen !== undefined && ` · ${maskAmounts ? '••••' : money(row.amountFen)}`}</small>
          </div>
        </div>
        <button type="button" className="primary-button monthly-prompt-record" disabled={reminderTask.busy}
          onClick={() => recordReminder(row)}>去记一笔</button>
        <button type="button" className="monthly-prompt-dismiss" aria-label="本月忽略" title="本月忽略" disabled={reminderTask.busy}
          onClick={() => void reminderTask.run(() => repository.markMonthlyReminderHandled(row.id, today.slice(0, 7)))}>
          <Icon name="close" size={17} />
        </button>
      </article>)}
      {reminderTask.error && <p className="form-error" role="alert">{reminderTask.error}</p>}
    </section>}
    {monthBills.length ? <LedgerDays key={month} bills={monthBills} data={data} today={today} editBill={editBill} mask={maskAmounts} actions={actions} />
    : <Empty icon={<Icon name="receipt" />} title="本月还没有账单">
      <button type="button" className="secondary-button" onClick={() => newBill()}>记一笔</button>
    </Empty>}
    {pull && <div className="ledger-pull-hint" data-direction={pull.direction} data-armed={pull.armed}
      style={{ '--pull-distance': pull.reveal + 'px' } as CSSProperties} role="status">
      {pull.armed ? '松手' : pull.direction === 'up' ? '上拉' : '下拉'}查看 {Number(pull.target.slice(5))} 月
    </div>}
  </div>
}
