import { useMemo, useState } from 'react'
import { budgetUsage, monthlySpending } from '../data/budgets'
import { emptyFilters, queryBills } from '../data/bill-query'
import { amountText, monthLabel, summarize } from '../data/format'
import type { Bill, Snapshot } from '../data/model'
import { BillDay } from '../ui/BillDay'
import { Empty, MonthControl, useAction } from '../ui/controls'
import { Icon, RecordIcon } from '../ui/icons'
import { Impact, Spark, Television } from '../ui/p4'
import { useRepository } from '../ui/RepositoryProvider'

const shortcuts = [
  { id: 'statements', label: '账单', icon: 'receipt' },
  { id: 'budgets', label: '预算', icon: 'gauge' },
  { id: 'assets', label: '资产', icon: 'wallet' },
  { id: 'subscriptions', label: '订阅', icon: 'repeat' },
] as const

const summaryCards = [
  { type: 'income', label: '收入' },
  { type: 'expense', label: '支出' },
] as const

function LedgerDays({ bills, data, today, editBill, mask }: {
  bills: Bill[]; data: Snapshot; today: string; editBill: (bill: Bill) => void; mask: boolean
}) {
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
        mask={mask} entrances={entrances} />)}
  </div>
}

export function Ledger({ data, month, today, onMonth, newBill, editBill, shortcut, noticeCount, search, calendar }: {
  data: Snapshot; month: string; today: string; onMonth: (value: string) => void; newBill: () => void
  editBill: (bill: Bill) => void; shortcut: (value: typeof shortcuts[number]['id']) => void
  noticeCount: number; search: () => void; calendar: () => void
}) {
  const repository = useRepository()
  const maskTask = useAction()
  const { maskAmounts } = data.settings.home
  const { results: monthBills } = useMemo(() => queryBills(data.bills, month, emptyFilters), [data.bills, month])
  const totals = summarize(monthBills)
  const spending = monthlySpending(monthBills, month)
  const overBudget = data.budgets.some(row => row.month === month && budgetUsage(row, spending).over)

  return <div className="ledger-page">
    <header className="ledger-hero">
      <div className="ledger-headline">
        <h1 className="ledger-title">明细<Spark className="ledger-title-spark" /></h1>
        <MonthControl month={month} onChange={onMonth} trigger={open =>
          <button type="button" className="ledger-month" aria-label={'选择月份，当前 ' + monthLabel(month)} onClick={open}>
            <Television tuning>
              <span>{Number(month.slice(0, 4))}年</span>
              <strong>{Number(month.slice(5))}月 <Icon name="caret-down" size={11} /></strong>
            </Television>
          </button>} />
        <div className="ledger-tools">
          <button type="button" className="icon-button" aria-label="搜索账单" onClick={search}><Icon name="search" size={22} /></button>
          <button type="button" className="icon-button" aria-label="记账日历" onClick={calendar}><Icon name="calendar" size={22} /></button>
          <button type="button" className="icon-button" aria-label={maskAmounts ? '显示金额' : '隐藏金额'}
            disabled={maskTask.busy} onClick={() => void maskTask.run(() => repository.saveHome({ maskAmounts: !maskAmounts }))}>
            <Icon name={maskAmounts ? 'hide' : 'show'} size={22} />
          </button>
        </div>
      </div>
      <dl className="ledger-summary">
        {summaryCards.map(({ type, label }) => {
          const amount = maskAmounts ? '••••' : amountText(totals[type], 2, true)
          return <div key={type} className={'ledger-total ledger-total-' + type}>
            {type === 'expense' && <Impact className="ledger-total-impact" />}
            <dt>{label}</dt>
            <dd data-long={amount.length > (type === 'expense' ? 9 : 8)}>{amount}</dd>
          </div>
        })}
      </dl>
      <nav className="ledger-shortcuts" aria-label="快捷入口">
        {shortcuts.map(({ id, label, icon }) =>
          <button type="button" key={id} onClick={() => shortcut(id)}
            aria-label={id === 'budgets' && overBudget ? '预算，有超支' : id === 'subscriptions' && noticeCount ? '订阅，' + noticeCount + ' 项提醒' : undefined}>
            <span className="ledger-shortcut-icon">
              {icon === 'gauge' ? <Icon name={icon} size={29} /> : <RecordIcon name={icon} size={29} />}
              {id === 'budgets' && overBudget && <i className="ledger-budget-dot" aria-hidden="true" />}
              {id === 'subscriptions' && noticeCount > 0 && <i className="ledger-notice" aria-hidden="true">{noticeCount}</i>}
            </span>
            <span className="sticker-label">{label}</span>
          </button>)}
      </nav>
    </header>
    {maskTask.error && <p className="form-error" role="alert">{maskTask.error}</p>}
    {monthBills.length ? <LedgerDays key={month} bills={monthBills} data={data} today={today} editBill={editBill} mask={maskAmounts} />
    : <Empty icon={<Icon name="receipt" />} title="本月还没有账单">
      <button type="button" className="secondary-button" onClick={newBill}>记一笔</button>
    </Empty>}
  </div>
}
