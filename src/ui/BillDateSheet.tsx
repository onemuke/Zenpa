import { localDate, shiftDate } from '../data/format'
import { DateSheet } from './DatePicker'

function quickDates() {
  const today = localDate()
  return ['今天', '昨天', '前天'].map((label, index) => ({ label, date: shiftDate(today, -index) }))
}

export function billDateLabel(date: string) {
  const dates = quickDates()
  const sameYear = date.slice(0, 4) === dates[0].date.slice(0, 4)
  return dates.find(option => option.date === date)?.label ?? date.slice(sameYear ? 5 : 2).replaceAll('-', '/')
}

export function BillDateSheet({ date, selectDate, close }: {
  date: string; selectDate: (date: string) => void; close: () => void
}) {
  return <DateSheet title="账单日期" max={localDate()} value={date} onChange={selectDate} close={close} />
}
