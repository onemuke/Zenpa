import { useMemo } from 'react'
import { budgetUsage, monthlySpending } from '../data/budgets'
import { emptyFilters, queryBills } from '../data/bill-query'
import { amountText, monthLabel, summarize } from '../data/format'
import type { Bill, Snapshot } from '../data/model'
import { BillDay } from '../ui/BillDay'
import { Empty, MonthControl, useAction } from '../ui/controls'
import { Icon } from '../ui/icons'
import { useRepository } from '../ui/RepositoryProvider'

const shortcuts = [
  { id: 'statements', label: '账单', icon: 'receipt' },
  { id: 'budgets', label: '预算', icon: 'gauge' },
  { id: 'assets', label: '资产', icon: 'wallet' },
  { id: 'subscriptions', label: '订阅', icon: 'repeat' },
] as const

export function Ledger({ data, month, today, onMonth, newBill, editBill, shortcut, noticeCount, search, calendar }: {
  data: Snapshot; month: string; today: string; onMonth: (value: string) => void; newBill: () => void
  editBill: (bill: Bill) => void; shortcut: (value: typeof shortcuts[number]['id']) => void
  noticeCount: number; search: () => void; calendar: () => void
}) {
  const repository = useRepository()
  const maskTask = useAction()
  const { maskAmounts } = data.settings.home
  const { results: monthBills } = useMemo(() => queryBills(data.bills, month, emptyFilters), [data.bills, month])
  const { income, expense } = summarize(monthBills)
  const spending = monthlySpending(monthBills, month)
  const overBudget = data.budgets.some(row => row.month === month && budgetUsage(row, spending).over)
  const days = new Map<string, Bill[]>()
  for (const bill of monthBills) {
    const day = days.get(bill.date)
    if (day) day.push(bill)
    else days.set(bill.date, [bill])
  }

  return <div className="ledger-page">
    <header className="ledger-hero">
      <div className="ledger-headline">
        <h1>明细</h1>
        <div>
          <button type="button" className="icon-button" aria-label="搜索账单" onClick={search}><Icon name="search" size={22} /></button>
          <button type="button" className="icon-button" aria-label="记账日历" onClick={calendar}><Icon name="calendar" size={22} /></button>
          <button type="button" className="icon-button" aria-label={maskAmounts ? '显示金额' : '隐藏金额'}
            disabled={maskTask.busy} onClick={() => void maskTask.run(() => repository.saveHome({ maskAmounts: !maskAmounts }))}>
            <Icon name={maskAmounts ? 'hide' : 'show'} size={22} />
          </button>
        </div>
      </div>
      <div className="ledger-summary">
        <MonthControl month={month} onChange={onMonth} trigger={open =>
          <button type="button" className="ledger-month" aria-label={'选择月份，当前 ' + monthLabel(month)} onClick={open}>
            <span>{Number(month.slice(0, 4))}年</span>
            <strong>{Number(month.slice(5))}月 <Icon name="caret-down" size={15} /></strong>
          </button>} />
        <dl>
          <div><dt>收入</dt><dd>{maskAmounts ? '••••' : amountText(income, 2, true)}</dd></div>
          <div><dt>支出</dt><dd>{maskAmounts ? '••••' : amountText(expense, 2, true)}</dd></div>
        </dl>
      </div>
      <nav className="ledger-shortcuts" aria-label="快捷入口">
        {shortcuts.map(({ id, label, icon }) =>
          <button type="button" key={id} onClick={() => shortcut(id)}
            aria-label={id === 'budgets' && overBudget ? '预算，有超支' : id === 'subscriptions' && noticeCount ? '订阅，' + noticeCount + ' 项提醒' : undefined}>
            <span className="ledger-shortcut-icon">
              <Icon name={icon} size={22} />
              {id === 'budgets' && overBudget && <i className="ledger-budget-dot" aria-hidden="true" />}
              {id === 'subscriptions' && noticeCount > 0 && <i className="ledger-notice" aria-hidden="true">{noticeCount}</i>}
            </span>
            {label}
          </button>)}
      </nav>
    </header>
    {maskTask.error && <p className="form-error" role="alert">{maskTask.error}</p>}
    {days.size ? <div className="ledger-days" aria-label="流水明细">
      {[...days].map(([date, bills]) =>
        <BillDay key={date} date={date} bills={bills} data={data} today={today} editBill={editBill} mask={maskAmounts} />)}
    </div> : <Empty icon={<Icon name="receipt" />} title="本月还没有账单">
      <button type="button" className="secondary-button" onClick={newBill}>记一笔</button>
    </Empty>}
  </div>
}
