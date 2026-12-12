import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { budgetUsage, monthlySpending } from '../data/budgets'
import { emptyFilters, queryBills } from '../data/bill-query'
import { amountText, money, shortDate, monthLabel, summarize } from '../data/format'
import type { Bill, MonthlyReminder, Snapshot } from '../data/model'
import television from '../assets/zenpa-tv.webp?inline'
import { monthlyReminderDate } from '../data/reminders'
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

function ReminderStrip({ rows, month, mask, record }: {
  rows: MonthlyReminder[]; month: string; mask: boolean; record: (row: MonthlyReminder) => void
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
          <small>{shortDate(monthlyReminderDate(month, row.dayOfMonth))}{row.amountFen !== undefined && ` · ${mask ? '••••' : money(row.amountFen)}`}</small>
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
      <div className="ledger-summary" key={month}>
        {summaryCards.map(({ type, label }) => {
          const amount = maskAmounts ? '••••' : amountText(totals[type], 2, true)
          const refreshed = highlight?.totals.includes(type)
          const digits = amount.replace(/[.,]/g, '').length
          const amountWidth = digits * .68 + (amount.length - digits) * .28 + .25
          return <button key={type} type="button" className={'ledger-total ledger-total-' + type}
            aria-label={'查看' + label + '图表'} onClick={() => chart(type)}>
            <span className="ledger-total-label"><Icon name={type === 'income' ? 'arrow-up' : 'arrow-down'} size={17} />{label}</span>
            <span className="ledger-total-amount" key={refreshed ? highlight?.sequence : 0} data-refreshed={refreshed ? '' : undefined}
              style={{ '--amount-width': amountWidth } as CSSProperties}>{amount}</span>
          </button>
        })}
        <svg className="summary-impact" viewBox="0 0 48 80" aria-hidden="true">
          <path d="M29 1 19 29 4 18 13 38 0 44 15 47 7 63 22 53 19 79 31 50 46 58 36 43 48 35 33 34 41 16 27 28Z" />
          <path fill="#fff" d="M25 18 21 35 12 29 18 40 10 43 21 44 15 54 26 46 24 62 30 44 39 51 32 40 39 37 28 38 34 26 23 35Z" />
        </svg>
        <div className="ledger-balance">{month === current ? '本月结余' : '当月结余'}<strong>{maskAmounts ? '••••' : money(totals.balance)}</strong></div>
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
    {month === current && reminders.length > 0 && <ReminderStrip rows={reminders} month={current} mask={maskAmounts} record={recordReminder} />}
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
