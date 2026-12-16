import type { ReactNode } from 'react'
import { dayLabel } from '../data/format'

const weekdays = ['周一', '周二', '周三', '周四', '周五', '周六', '周日']

export function CalendarWeek() {
  return <div className="subscription-calendar-week">
    {weekdays.map(label => <small key={label}>{label}</small>)}
  </div>
}

export function MonthGrid<T extends { date: string; day: number }>({ calendar, today, selected, onSelect, cell }: {
  calendar: { days: T[]; offset: number }; today: string; selected: string | null; onSelect: (date: string) => void
  cell: (day: T) => {
    label: string; heat?: number; payment?: 'pending' | 'paid' | 'overdue'; badge?: ReactNode; content?: ReactNode
  }
}) {
  const { days, offset } = calendar
  return <>
    <CalendarWeek />
    <div className="subscription-calendar-grid" key={days[0].date}>
      {Array.from({ length: offset }, (_, i) => <span key={i} />)}
      {days.map(row => {
        const { date, day } = row
        const { label, heat, payment, badge, content } = cell(row)
        return <button type="button" key={date} aria-label={dayLabel(date) + label}
          aria-current={date === today ? 'date' : undefined} aria-pressed={date === selected}
          data-heat={heat} data-future={date > today || undefined} data-payment={payment} onClick={() => onSelect(date)}>
          <span className="subscription-day-number">{day}{badge}</span>
          {content}
          {date === today && <span className="subscription-today" aria-hidden="true">{payment ? '今' : '今天'}</span>}
        </button>
      })}
    </div>
  </>
}
