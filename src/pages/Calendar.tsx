import { MonthlyReminderEditor } from '../ui/MonthlyReminderEditor'
import { EmptyArt } from '../ui/EmptyArt'
import { DialogPresence } from '../ui/animation'
import { useMemo, useRef, useState } from 'react'
import { calendarMonth, calendarSpending } from '../data/calendar'
import { amountText, compactMoney, shiftMonth } from '../data/format'
import type { Bill, BillType, BookData, MonthlyReminder } from '../data/model'
import { compareReminders, monthlyReminderDate, pendingMonth, type DueReminder } from '../data/reminders'
import { usePrivacyMode } from '../native/preferences'
import { LedgerDays, type LedgerActions } from '../ui/BillDay'
import { Icon } from '../ui/icons'
import { MonthGrid } from '../ui/MonthGrid'
import { MonthToolbar } from '../ui/p4'

const compact = new Intl.NumberFormat('zh-CN', { notation: 'compact', maximumFractionDigits: 1 })

function CalendarAmount({ type, value }: { type: BillType; value: bigint }) {
  const amount = value >= 1_000_000n ? compact.format(Number(value) / 100) : amountText(value).replace(/\.00$/, '')
  return <small className={'calendar-' + type} data-long={amount.length > 6 || undefined} aria-hidden="true">
    {type === 'income' ? '+' : '−'}{amount}
  </small>
}

function Total({ label, value, privacy }: { label: string; value: bigint; privacy: boolean }) {
  const [whole, fraction] = privacy ? ['••••'] : compactMoney(value).split('.')
  return <span>{label}<strong style={{ fontSize: Math.min(5, 37 / (whole.length + 2)) + 'cqi' }}>
    {whole}{fraction && <small>.{fraction}</small>}
  </strong></span>
}

export function Calendar({ data, bills, month, today, selected, onSelect, onMonth, back, actions, highlightId, editBill, recordReminder, skipReminder, due, notify }: {
  notify: (message: string) => void
  data: BookData; bills: Bill[]; month: string; today: string; selected: string; onSelect: (date: string) => void
  onMonth: (month: string) => void; back: () => void; actions: LedgerActions; highlightId?: string; editBill: (bill: Bill) => void
  due: DueReminder[]; recordReminder: (row: DueReminder) => void; skipReminder: (row: DueReminder) => void
}) {
  const [editing, setEditing] = useState<MonthlyReminder | 'new' | null>(null)
  const privacy = usePrivacyMode()
  const start = useRef<{ x: number; y: number } | null>(null)
  const calendar = useMemo(() => calendarMonth(month, bills), [month, bills])
  const spending = useMemo(() => calendarSpending(calendar, today), [calendar, today])
  const current = today.slice(0, 7)
  const latest = month < current ? calendar.days.filter(row => row.records.length).at(-1) : undefined
  const focused = selected.startsWith(month) ? selected : month === current ? today : latest?.date ?? month + '-01'
  const day = calendar.days.find(row => row.date === focused)!
  const { totals } = calendar
  const reminders = useMemo(() => {
    const dates = new Map<string, MonthlyReminder[]>()
    for (const row of [...(data.settings.reminder.schedules ?? [])].sort(compareReminders)) {
      if (!pendingMonth(row, month)) continue
      if (month < current && !due.some(item => item.id === row.id && item.dueDate.startsWith(month))) continue
      const date = monthlyReminderDate(month, row.dayOfMonth)
      dates.set(date, [...(dates.get(date) ?? []), row])
    }
    return dates
  }, [month, current, data.settings.reminder.schedules, due])
  const dayReminders = reminders.get(focused) ?? []
  return <div className="calendar-page">
    <MonthToolbar month={month} onMonth={onMonth} back={back}>
      <button type="button" className="secondary-button" onClick={() => { onMonth(current); onSelect(today) }}>今天</button>
    </MonthToolbar>
    <section className="card subscription-calendar" aria-label="记账日历">
      <div className="calendar-totals" data-balance={privacy || !totals.balance ? 'zero' : totals.balance > 0n ? 'positive' : 'negative'}>
        <Total label="收入" value={totals.income} privacy={privacy} />
        <Total label="支出" value={totals.expense} privacy={privacy} />
        <Total label="结余" value={totals.balance} privacy={privacy} />
      </div>
      <div className="calendar-swipe"
        onTouchStart={({ touches }) => {
          start.current = touches.length === 1 ? { x: touches[0].clientX, y: touches[0].clientY } : null
        }}
        onTouchCancel={() => { start.current = null }}
        onTouchEnd={({ changedTouches }) => {
          if (!start.current) return
          const dx = changedTouches[0].clientX - start.current.x
          const dy = changedTouches[0].clientY - start.current.y
          start.current = null
          if (Math.abs(dx) < 48 || Math.abs(dx) < Math.abs(dy) * 1.5) return
          if (month === (dx < 0 ? '9999-12' : '0001-01')) return
          onMonth(shiftMonth(month, dx < 0 ? 1 : -1))
        }}>
        <MonthGrid calendar={calendar} today={today} selected={focused} onSelect={onSelect} cell={({ date, income, expense }) => {
          const count = reminders.get(date)?.length
          return {
            label: (privacy ? '' : '，收入 ' + compactMoney(income) + '，支出 ' + compactMoney(expense)) + (count ? '，固定收支提醒 ' + count + ' 条' : ''),
            badge: count && <i className="calendar-bell" aria-hidden="true"><Icon name="bell" size={11} active /></i>,
            heat: !privacy && expense ? Math.ceil(3 * Math.sqrt(Number(expense) / Number(spending.peak))) : undefined,
            content: privacy ? (income || expense ? <small>••••</small> : null) : <>
              {income > 0n && <CalendarAmount type="income" value={income} />}
              {expense > 0n && <CalendarAmount type="expense" value={expense} />}</>,
          }
        }} />
      </div>
      <div className="calendar-insights">
        <span>消费 <b>{spending.days}</b> 天</span><span>支出 <b>{spending.count}</b> 笔</span>
        <span>日均支出 <b>{privacy ? '••••' : compactMoney(spending.average)}</b></span>
      </div>
    </section>
    <DialogPresence>{editing && <MonthlyReminderEditor item={editing === 'new' ? undefined : editing}
      today={focused} data={data} notify={notify} close={() => setEditing(null)} />}</DialogPresence>
    <section className="calendar-day-details" aria-label="当天账单">
      <LedgerDays key={focused} emptyDate={focused} bills={day.records} data={data} today={today} editBill={editBill} actions={actions} highlightId={highlightId}
        reminderButton={<button type="button" className="bill-day-add calendar-add-reminder"
          aria-label={`新增每月 ${day.day} 日提醒`} onClick={() => setEditing('new')}><Icon name="bell" size={17} /></button>}>
        {!day.records.length && !dayReminders.length && focused <= today &&
          <EmptyArt art="ledger" size={76} action={{ label: '点小电视记一笔', run: () => actions.add(focused) }} />}
        {dayReminders.map(row => {
          const occurrence = due.find(item => item.id === row.id && item.dueDate === focused)
          return <div className="calendar-reminder" key={row.id}>
            <button type="button" className="calendar-edit" aria-label={'编辑' + row.title} onClick={() => setEditing(row)}>
              <Icon name="bell" size={17} active />
              <span className="row-copy"><strong>{row.title}</strong>
                <small>{row.type === 'income' ? '收入' : '支出'} {row.amountFen !== undefined && (privacy ? '••••' : compactMoney(row.amountFen))}</small>
              </span>
              <Icon name="caret-right" size={14} />
            </button>
            {occurrence ? <>
              <button type="button" className="calendar-skip" onClick={() => skipReminder(occurrence)}>跳过</button>
              <button type="button" aria-label={'记录' + row.title} onClick={() => recordReminder(occurrence)}>{focused < today ? '补记' : '记一笔'}</button>
            </> : <b>未到期</b>}
          </div>
        })}
      </LedgerDays>
    </section>
  </div>
}
