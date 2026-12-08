import { Icon } from '../ui/icons'
import { useMemo } from 'react'
import { calendarMonth } from '../data/calendar'
import { dayLabel, money } from '../data/format'
import type { Bill, Snapshot } from '../data/model'
import { BillDay } from '../ui/BillDay'
import { Empty, MonthControl, SubHeader } from '../ui/controls'

const weekdays = ['一', '二', '三', '四', '五', '六', '日']
const compact = new Intl.NumberFormat('zh-CN', { notation: 'compact', maximumFractionDigits: 1 })
function compactAmount(value: bigint) {
  if (value < 100_000n) return String(Number(value) / 100)
  return compact.format(Number(value) / 100)
}

export function Calendar({ data, month, today, selected, onSelect, onMonth, back, newBill, editBill }: {
  data: Snapshot; month: string; today: string; selected: string; onSelect: (date: string) => void
  onMonth: (month: string) => void; back: () => void; newBill: (date: string) => void; editBill: (bill: Bill) => void
}) {
  const calendar = useMemo(() => calendarMonth(month, data.bills), [month, data.bills])
  const focused = selected.startsWith(month) ? selected : today.startsWith(month) ? today : month + '-01'
  const day = calendar.days.find(row => row.date === focused)!
  return <>
    <SubHeader title="记账日历" back={back} backLabel="账单" action={<MonthControl month={month} onChange={onMonth} />} />
    <section className="card calendar-card" aria-label="月历">
      <div className="calendar-grid calendar-week" aria-hidden="true">{weekdays.map(day => <span key={day}>{day}</span>)}</div>
      <div className="calendar-grid">
        {Array.from({ length: calendar.offset }, (_, index) => <span key={'empty' + index} />)}
        {calendar.days.map(row => <button type="button" className="calendar-day" key={row.date} aria-pressed={focused === row.date}
          aria-current={row.date === today ? 'date' : undefined} onClick={() => onSelect(row.date)}
          aria-label={dayLabel(row.date) + '，收入 ' + money(row.income) + '，支出 ' + money(row.expense)}>
          <strong>{row.day}{row.expense > 0n && <i aria-hidden="true" />}</strong>
          {row.income > 0n && <small className="calendar-income" aria-hidden="true">+{compactAmount(row.income)}</small>}
          {row.expense > 0n && <small className="calendar-expense" aria-hidden="true">−{compactAmount(row.expense)}</small>}
        </button>)}
      </div>
    </section>
    <section aria-label="当天账单">
      <div className="section-heading"><h2>{dayLabel(day.date)}</h2>
        <button className="primary-button" type="button" onClick={() => newBill(day.date)}><Icon name="plus" size={17} />记一笔</button>
      </div>
      {day.records.length ? <BillDay date={day.date} bills={day.records} data={data} editBill={editBill} />
        : <div className="card"><Empty icon={<Icon name="calendar" />} title="当天还没有账单" /></div>}
    </section>
  </>
}
