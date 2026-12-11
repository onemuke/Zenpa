import { localDate, shiftDate, validDate } from '../data/format'
import { Sheet } from './controls'

function quickDates() {
  const today = localDate()
  return ['今天', '昨天', '前天'].map((label, index) => ({ label, date: shiftDate(today, -index) }))
}

export function billDateLabel(date: string) {
  return quickDates().find(option => option.date === date)?.label ?? date.slice(5).replace('-', '/')
}

export function BillDateSheet({ date, selectDate, close }: {
  date: string; selectDate: (date: string) => void; close: () => void
}) {
  return <Sheet title="账单日期" compact close={close}>
    <div className="sheet-scroll editor-date">
      <div className="editor-date-shortcuts" role="group" aria-label="快捷日期">
        {quickDates().map(option => <button type="button" className={option.date === date ? 'primary-button' : 'secondary-button'}
          key={option.date} aria-pressed={option.date === date} onClick={() => { selectDate(option.date); close() }}>{option.label}</button>)}
      </div>
      <label className="field"><input aria-label="选择日期" type="date" min="0001-01-01" max="9999-12-31" value={date}
        onChange={event => { if (validDate(event.currentTarget.value)) selectDate(event.currentTarget.value) }} /></label>
    </div>
    <footer className="sheet-footer"><button type="button" className="primary-button" onClick={close}>确定</button></footer>
  </Sheet>
}
