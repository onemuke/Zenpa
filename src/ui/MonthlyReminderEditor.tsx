import { useState } from 'react'
import { inputAmount, monthLabel, parseAmount } from '../data/format'
import { billTypeLabels, type BillType, type MonthlyReminder, type Snapshot } from '../data/model'
import { defaultMonthlyTime } from '../data/reminders'
import { requestZenpaNotifications } from '../native/notifications'
import { DialogPresence } from './animation'
import { Confirm, Select, Sheet, useAction } from './controls'
import { DateField } from './DatePicker'
import { Icon } from './icons'
import { SwitchTabs } from './p4'
import { useRepository } from './RepositoryProvider'

export function MonthlyReminderEditor({ item, data, today, close, notify }: {
  item?: MonthlyReminder; data: Snapshot; today: string; close: () => void; notify: (value: string) => void
}) {
  const repository = useRepository()
  const task = useAction()
  const [title, setTitle] = useState(item?.title ?? '')
  const startMonth = item?.startMonth ?? today.slice(0, 7)
  const [day, setDay] = useState(item?.dayOfMonth ?? Number(today.slice(8)))
  const [time, setTime] = useState(item?.time ?? defaultMonthlyTime)
  const [type, setType] = useState<BillType>(item?.type ?? 'income')
  const [categoryId, setCategoryId] = useState(item?.categoryId ?? '')
  const [amount, setAmount] = useState(item?.amountFen === undefined ? '' : inputAmount(item.amountFen))
  const [note, setNote] = useState(item?.note ?? '')
  const [confirm, setConfirm] = useState(false)
  const categories = data.categories.filter(row => row.type === type && (!row.disabled || row.id === item?.categoryId))
  const category = categories.find(row => row.id === categoryId)
    ?? (type === 'income' ? categories.find(row => row.id === 'salary') : undefined) ?? categories[0]

  return <>
    <Sheet title={item ? '编辑提醒' : '新增提醒'} close={close} busy={task.busy} compact>
      <form className="sheet-form" onSubmit={event => {
        event.preventDefault()
        void task.run(async () => {
          if (!category) throw new Error('请选择分类')
          const amountFen = amount.trim() ? parseAmount(amount) : undefined
          if (amountFen === null || amountFen === 0) throw new Error('请输入大于 0 的金额')
          await repository.saveMonthlyReminder({ title, startMonth, dayOfMonth: day, time, type, categoryId: category.id,
            accountId: item?.accountId, amountFen, note, enabled: item?.enabled ?? true }, item?.id)
          close()
          notify('提醒已保存')
          if (item?.enabled !== false) void requestZenpaNotifications(notify)
        })
      }}>
        <div className="sheet-scroll field-grid monthly-reminder-form">
          {!item && <strong className="full-field reminder-start">{monthLabel(startMonth)}起每月提醒</strong>}
          <label className="field full-field">标题<input required maxLength={32} value={title}
            onChange={event => setTitle(event.currentTarget.value)} /></label>
          <div className="full-field"><SwitchTabs label="收支类型" options={billTypeLabels} value={type} onChange={next => {
            if (next === type) return
            setType(next)
            setCategoryId('')
          }} /></div>
          <label className="field">每月日期<DateField mode="day" title="每月日期" value={String(day)} onChange={value => setDay(Number(value))} /></label>
          <label className="field">提醒时间<input type="time" required value={time} onChange={event => setTime(event.target.value)} /></label>
          <label className="field full-field">分类<Select value={category?.id ?? ''} onChange={event => setCategoryId(event.currentTarget.value)}>
            {categories.map(row => <option key={row.id} value={row.id}>{row.name}{row.disabled && ' · 已停用'}</option>)}
          </Select></label>
          <label className="field full-field">金额<input inputMode="decimal" placeholder="选填" value={amount}
            onChange={event => setAmount(event.currentTarget.value)} /></label>
          <label className="field full-field">备注<input placeholder="选填" maxLength={200} value={note}
            onChange={event => setNote(event.currentTarget.value)} /></label>
          {task.error && <p className="form-error full-field" role="alert">{task.error}</p>}
        </div>
        <footer className="sheet-footer">
          {item && <button type="button" className="icon-button danger-text" aria-label="删除提醒" disabled={task.busy}
            onClick={() => setConfirm(true)}><Icon name="delete" size={20} /></button>}
          <button type="submit" className="primary-button" disabled={task.busy}>{task.busy ? '保存中…' : '保存'}</button>
        </footer>
      </form>
    </Sheet>
    <DialogPresence>{item && confirm && <Confirm title={`删除「${item.title}」？`} description="删除后将停止这项提醒。"
      actionLabel="删除提醒" close={() => setConfirm(false)} action={async () => {
        await repository.deleteMonthlyReminder(item.id)
        close()
        notify('提醒已删除')
      }} />}</DialogPresence>
  </>
}
