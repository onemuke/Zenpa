import { AnimatePresence, m } from 'motion/react'
import { useCallback, useMemo, useRef, useState, type CSSProperties } from 'react'
import { budgetUsage, monthlySpending } from '../data/budgets'
import { emptyFilters, queryBills } from '../data/bill-query'
import { amountText, compactMoney, shortDate, monthLabel, summarize } from '../data/format'
import type { Bill, MonthlyReminder, Snapshot } from '../data/model'
import television from '../assets/zenpa-tv.webp?inline'
import { monthlyReminderDate } from '../data/reminders'
import { LedgerDays, type LedgerActions } from '../ui/BillDay'
import { motionEase, motionTime, useAnimationPreference } from '../ui/animation'
import { Empty, MonthControl, useAction } from '../ui/controls'
import { FeatureIcon, Icon } from '../ui/icons'
import { P4HeroTitle, Spark, Television } from '../ui/p4'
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

function ScoreTV({ type }: { type: Bill['type'] }) {
  return <svg className="score-tv" viewBox="0 0 52 44" aria-hidden="true" focusable="false">
    <g stroke="var(--ink)" strokeLinejoin="round" strokeLinecap="round" strokeWidth="3">
      <path d="M15 4l8 8 10-9" fill="none" />
      <path d="M7 11h33l8 6v19l-6 5H10l-6-6V15Z" fill="var(--score-accent)" stroke="white" strokeWidth="6" />
      <path d="M7 11h33l8 6v19l-6 5H10l-6-6V15Z" fill="var(--score-accent)" />
      <rect x="4" y="11" width="40" height="26" rx="6" fill="white" />
      <rect x="8" y="15" width="32" height="18" rx="4" fill="var(--ink)" stroke="none" />
      {type === 'income' ? <path d="m12 23 3-4 3 4m12 0 3-4 3 4m-16 3q4 6 8 0"
        stroke="var(--score-accent)" fill="none" /> : <>
        <path d="M10 18h28l-3 7h-7l-4-5-4 5h-7Z" fill="var(--score-accent)" stroke="none" />
        <path d="m15 22 2-3m13 3 2-3m-10 9q4 2 6-1" fill="none" stroke="white" strokeWidth="2" />
      </>}
    </g>
  </svg>
}

function ReminderStrip({ rows, month, record }: {
  rows: MonthlyReminder[]; month: string; record: (row: MonthlyReminder) => void
}) {
  const repository = useRepository()
  const task = useAction()
  const [position, setPosition] = useState(0)
  const index = position % rows.length
  const row = rows[index]
  const start = useRef(0)
  const swiped = useRef(false)
  const cycle = (step: number) => setPosition((index + step + rows.length) % rows.length)

  return <section className="monthly-prompts" aria-label="到期日程">
    <div className="monthly-prompt">
      <button type="button" className="monthly-prompt-record" disabled={task.busy}
        onPointerDown={event => {
          swiped.current = false
          start.current = event.clientX
          event.currentTarget.setPointerCapture(event.pointerId)
        }}
        onPointerUp={event => {
          const delta = event.clientX - start.current
          swiped.current = Math.abs(delta) > 28
          if (swiped.current && rows.length > 1) cycle(delta < 0 ? 1 : -1)
        }}
        onClick={event => { if (!event.detail || !swiped.current) record(row) }}>
        <img src={television} alt="" />
        <span className="monthly-prompt-copy" key={row.id} aria-live="polite">
          <strong>{row.title}</strong>
          <small>{shortDate(monthlyReminderDate(month, row.dayOfMonth))}{row.amountFen !== undefined && ` · ${compactMoney(row.amountFen)}`}</small>
        </span>
        <span className="monthly-prompt-label">记一笔</span>
      </button>
      {rows.length > 1 && <button type="button" disabled={task.busy} aria-label={`下一条提醒，当前第${index + 1}条，共${rows.length}条`}
        onClick={() => cycle(1)}>{index + 1}/{rows.length}<Icon name="caret-right" size={13} /></button>}
      <button type="button" aria-label={'本月忽略' + row.title} title="本月忽略" disabled={task.busy}
        onClick={() => void task.run(() => repository.markMonthlyReminderHandled(row.id, month))}>
        <Icon name="close" size={18} />
      </button>
    </div>
    {task.error && <p className="form-error" role="alert">{task.error}</p>}
  </section>
}

export function Ledger({ data, month, today, onMonth, newBill, editBill, shortcut, search, reminders, recordReminder, actions, chart, highlight }: {
  data: Snapshot; month: string; today: string; onMonth: (value: string) => void; newBill: (date?: string) => void
  editBill: (bill: Bill) => void; shortcut: (value: typeof shortcuts[number]['id'], button: HTMLButtonElement) => void
  actions: LedgerActions; chart: (type: Bill['type']) => void
  highlight?: { id: string; sequence: number; totals: Bill['type'][] }
  search: () => void; reminders: MonthlyReminder[]; recordReminder: (row: MonthlyReminder) => void
}) {
  const page = useRef<HTMLDivElement>(null)
  const { reduced } = useAnimationPreference()
  const current = today.slice(0, 7)
  const latest = useMemo(() => data.bills.reduce((last, bill) => bill.date.slice(0, 7) > last ? bill.date.slice(0, 7) : last, current), [data.bills, current])
  const [tuning, setTuning] = useState<'up' | 'down'>()
  const tuneMonth = useCallback((value: string) => {
    if (value === month) return
    setTuning(value < month ? 'up' : 'down')
    onMonth(value)
  }, [month, onMonth])
  const pull = useMonthPull(page, month, latest, tuneMonth)
  const { results: monthBills } = useMemo(() => queryBills(data.bills, month, emptyFilters), [data.bills, month])
  const totals = summarize(monthBills)
  const balance = compactMoney(totals.balance)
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
        <button type="button" className="icon-button ledger-search-button" aria-label="搜索账单" onClick={search}><Icon name="search" size={23} /></button>
      </P4HeroTitle>
      <div className="ledger-summary">
        {summaryCards.map(({ type, label }) => {
          const [whole, fraction] = amountText(totals[type], 2, true).split('.')
          const cents = fraction === '00' ? '' : '.' + fraction
          // Rubik Black Italic 的 1 和千分位逗号比其他数字窄。
          const width = [...whole].reduce((sum, char) => sum + (char === ',' ? .32 : char === '1' ? .57 : .76), 0)
          const refreshed = highlight?.totals.includes(type)
          return <button key={type} type="button" className={'ledger-total ledger-total-' + type}
            aria-label={`${label} ${whole}${cents}，查看图表`} onClick={() => chart(type)}>
            <span className="ledger-total-label">
              <ScoreTV type={type} />{label}
              {type === 'income' ? <Spark className="score-glint" /> :
                <svg className="score-ticks" viewBox="0 0 28 22" aria-hidden="true">
                  <path d="M24 13 15 2l5-2 6 12ZM20 16 2 11l3-6 16 9ZM18 20 4 22l1-5 13 1Z"
                    fill="white" stroke="#111" strokeWidth="1.5" strokeLinejoin="round" />
                </svg>}
            </span>
            <span className="ledger-reel" aria-hidden="true">
              <AnimatePresence initial={false}>
                <m.span className="ledger-reel-value" key={month} style={{ '--whole-width': width } as CSSProperties}
                  initial={{ y: '100%' }} animate={{ y: 0 }} exit={{ y: '-100%' }}
                  transition={{ duration: reduced ? 0 : motionTime.page, ease: motionEase }}>
                  <span className="ledger-total-amount" key={refreshed ? highlight?.sequence : 0} data-refreshed={refreshed ? '' : undefined}>
                    <span className="ledger-digits" data-whole={whole}>{whole}</span>{cents && <small>{cents}</small>}
                  </span>
                </m.span>
              </AnimatePresence>
            </span>
          </button>
        })}
        <div className="ledger-balance" data-sign={totals.balance < 0n ? 'negative' : totals.balance > 0n ? 'positive' : 'zero'}>
          <span>{month === current ? '本月结余' : '当月结余'}</span><strong>{balance}</strong>
        </div>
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
    {month === current && reminders.length > 0 && <ReminderStrip rows={reminders} month={current} record={recordReminder} />}
    {monthBills.length ? <LedgerDays key={month} bills={monthBills} data={data} today={today} editBill={editBill} actions={actions} />
    : <Empty icon={<Icon name="receipt" />} title="本月还没有账单">
      <button type="button" className="secondary-button" onClick={() => newBill()}>记一笔</button>
    </Empty>}
    {pull && <div className="ledger-pull-hint" data-direction={pull.direction} data-armed={pull.armed}
      style={{ '--pull-distance': pull.reveal + 'px' } as CSSProperties} role="status">
      {pull.armed ? '松手' : pull.direction === 'up' ? '上拉' : '下拉'}查看 {Number(pull.target.slice(5))} 月
    </div>}
  </div>
}
