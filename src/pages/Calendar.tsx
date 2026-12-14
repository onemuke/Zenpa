import { useMemo } from 'react'
import { calendarMonth } from '../data/calendar'
import { money } from '../data/format'
import type { Bill, BillType, Snapshot } from '../data/model'
import { LedgerDays, type LedgerActions } from '../ui/BillDay'
import { MonthGrid } from '../ui/MonthGrid'
import { MonthToolbar } from '../ui/p4'

const compact = new Intl.NumberFormat('zh-CN', { notation: 'compact', maximumFractionDigits: 1 })

function CalendarAmount({ type, value }: { type: BillType; value: bigint }) {
  const yuan = (value + 50n) / 100n
  const amount = value < 100n ? '<1' : compact.format(yuan)
  return <small className={'calendar-' + type} aria-hidden="true">
    {type === 'income' ? '+' : '−'}{amount}
  </small>
}

export function Calendar({ data, month, today, selected, onSelect, onMonth, back, actions, editBill }: {
  data: Snapshot; month: string; today: string; selected: string; onSelect: (date: string) => void
  onMonth: (month: string) => void; back: () => void; actions: LedgerActions; editBill: (bill: Bill) => void
}) {
  const calendar = useMemo(() => calendarMonth(month, data.bills), [month, data.bills])
  const focused = selected.startsWith(month) ? selected : today.startsWith(month) ? today : month + '-01'
  const day = calendar.days.find(row => row.date === focused)!
  const { totals } = calendar
  return <div className="calendar-page">
    <MonthToolbar month={month} onMonth={onMonth} back={back}>
      <button type="button" className="secondary-button" onClick={() => { onMonth(today.slice(0, 7)); onSelect(today) }}>今天</button>
    </MonthToolbar>
    <section className="card subscription-calendar" aria-label="记账日历">
      <div className="calendar-totals" data-wide={totals.income >= 100_000_000n || totals.expense >= 100_000_000n || undefined}>
        <span>收入<strong>{money(totals.income)}</strong></span>
        <span>支出<strong>{money(totals.expense)}</strong></span>
        <span>结余<strong>{money(totals.balance)}</strong></span>
      </div>
      <MonthGrid calendar={calendar} today={today} selected={focused} onSelect={onSelect} cell={({ income, expense }) => ({
        label: '，收入 ' + money(income) + '，支出 ' + money(expense),
        content: <>{income > 0n && <CalendarAmount type="income" value={income} />}
          {expense > 0n && <CalendarAmount type="expense" value={expense} />}</>,
      })} />
    </section>
    <section className="calendar-day-details" aria-label="当天账单">
      <LedgerDays key={focused} emptyDate={focused} bills={day.records} data={data} today={today} editBill={editBill} actions={actions} />
    </section>
  </div>
}
