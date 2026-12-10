import { Icon } from '../ui/icons'
import { useMemo } from 'react'
import { calendarMonth } from '../data/calendar'
import { dayLabel, money } from '../data/format'
import type { Bill, BillType, Snapshot } from '../data/model'
import { BillDay } from '../ui/BillDay'
import { Empty, MonthControl } from '../ui/controls'
import { LedgerBackButton, P4HeroTitle } from '../ui/p4'

const weekdays = ['一', '二', '三', '四', '五', '六', '日']
const compact = new Intl.NumberFormat('zh-CN', { notation: 'compact', maximumFractionDigits: 0 })

function CalendarAmount({ type, value }: { type: BillType; value: bigint }) {
  const yuan = (value + 50n) / 100n
  const amount = value < 100n ? '<1' : compact.format(yuan)
  const unit = amount.match(/[万亿]+$/)?.[0] ?? ''
  return <small className={'calendar-' + type} aria-hidden="true">
    {type === 'income' ? '+' : '−'}{amount.slice(0, amount.length - unit.length)}{unit && <><wbr />{unit}</>}
  </small>
}

export function Calendar({ data, month, today, selected, onSelect, onMonth, back, newBill, editBill }: {
  data: Snapshot; month: string; today: string; selected: string; onSelect: (date: string) => void
  onMonth: (month: string) => void; back: () => void; newBill: (date: string) => void; editBill: (bill: Bill) => void
}) {
  const calendar = useMemo(() => calendarMonth(month, data.bills), [month, data.bills])
  const focused = selected.startsWith(month) ? selected : today.startsWith(month) ? today : month + '-01'
  const day = calendar.days.find(row => row.date === focused)!
  const [selectedDate, selectedWeekday] = dayLabel(day.date, true).split(' ')
  return <div className="calendar-page">
    <header className="calendar-hero">
      <P4HeroTitle title="记账日历">
        <LedgerBackButton back={back} />
      </P4HeroTitle>
      <div className="calendar-toolbar"><MonthControl month={month} onChange={onMonth} /></div>
    </header>
    <section className="card calendar-card" aria-label="月历">
      <div className="calendar-grid calendar-week" aria-hidden="true">{weekdays.map(day => <span key={day}>{day}</span>)}</div>
      <div className="calendar-grid">
        {Array.from({ length: calendar.offset }, (_, index) => <span key={'empty' + index} />)}
        {calendar.days.map(row => <button type="button" className="calendar-day" key={row.date} aria-pressed={focused === row.date}
          aria-current={row.date === today ? 'date' : undefined} onClick={() => onSelect(row.date)}
          aria-label={dayLabel(row.date) + '，收入 ' + money(row.income) + '，支出 ' + money(row.expense)}>
          <strong>{row.day}</strong>
          {row.income > 0n && <CalendarAmount type="income" value={row.income} />}
          {row.expense > 0n && <CalendarAmount type="expense" value={row.expense} />}
        </button>)}
      </div>
    </section>
    <section className="calendar-day-details" aria-label="当天账单">
      <div className="section-heading"><h2>{selectedDate} <span>{selectedWeekday}</span></h2>
        <button className="primary-button" type="button" onClick={() => newBill(day.date)}><Icon name="plus" size={17} />记一笔</button>
      </div>
      {day.records.length ? <BillDay date={day.date} bills={day.records} data={data} editBill={editBill} />
        : <div className="card"><Empty icon={<Icon name="calendar" />} title="当天还没有账单" /></div>}
    </section>
  </div>
}
