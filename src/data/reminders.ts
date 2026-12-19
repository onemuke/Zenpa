import { daysInMonth, localDate, shiftMonth } from './format'
import type { MonthlyReminder, ReminderSettings } from './model'

export const defaultMonthlyTime = '09:30'
export const defaultReminder: ReminderSettings = { time: '21:00', enabledSince: null }

export function validReminderTime(value: unknown): value is string {
  return typeof value === 'string' && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value)
}

function localTime(now: Date) {
  return String(now.getHours()).padStart(2, '0') + ':' + String(now.getMinutes()).padStart(2, '0')
}

export function compareReminders(a: MonthlyReminder, b: MonthlyReminder) {
  return a.dayOfMonth - b.dayOfMonth || (a.time ?? defaultMonthlyTime).localeCompare(b.time ?? defaultMonthlyTime)
}

export function nextReminderCheck(now: Date, settings?: ReminderSettings) {
  const today = localDate(now)
  const month = today.slice(0, 7)
  const midnight = new Date(now)
  let next = midnight.setHours(24, 0, 0, 0)
  const consider = (time: string) => {
    const at = new Date(today + 'T' + time + ':00').getTime()
    if (at > now.getTime() && at < next) next = at
  }
  if (settings?.enabledSince && settings.enabledSince <= today && settings.dailyDismissedOn !== today) consider(settings.time)
  for (const row of settings?.schedules ?? []) {
    if (pendingMonth(row, month) && monthlyReminderDate(month, row.dayOfMonth) === today) consider(row.time ?? defaultMonthlyTime)
  }
  return next
}

export function dailyReminder(settings: ReminderSettings, records: readonly { date: string }[], now: Date) {
  const today = localDate(now)
  if (!settings.enabledSince || settings.enabledSince > today || records.some(row => row.date === today)) return undefined

  const yesterday = new Date(today + 'T00:00:00Z')
  yesterday.setUTCDate(yesterday.getUTCDate() - 1)
  const missedDate = yesterday.toISOString().slice(0, 10)
  const time = localTime(now)
  const dueToday = time >= settings.time && settings.dailyDismissedOn !== today
  const dueMissed = missedDate >= settings.enabledSince && settings.missedDismissedOn !== today
    && !records.some(row => row.date === missedDate)
  if (!dueToday && !dueMissed) return undefined
  return { today, dueToday, missedDate: dueMissed ? missedDate : undefined }
}

export function monthlyReminderDate(month: string, dayOfMonth: number) {
  const day = Math.min(dayOfMonth, daysInMonth(month))
  return month + '-' + String(day).padStart(2, '0')
}

export type DueReminder = MonthlyReminder & { dueDate: string }

export function pendingMonth(row: MonthlyReminder, month: string) {
  return row.enabled && (!row.startMonth || month >= row.startMonth) && (!row.handledMonth || month > row.handledMonth)
}

// 新一期到点前，上一期仍可按原日期补记。
export function dueReminderDate(row: MonthlyReminder, now: Date) {
  const today = localDate(now)
  const month = today.slice(0, 7)
  const due = monthlyReminderDate(month, row.dayOfMonth) + 'T' + (row.time ?? defaultMonthlyTime)
  const period = today + 'T' + localTime(now) >= due ? month : shiftMonth(month, -1)
  return pendingMonth(row, period) ? monthlyReminderDate(period, row.dayOfMonth) : undefined
}

export function dueMonthlyReminders(settings: ReminderSettings, now: Date): DueReminder[] {
  return (settings.schedules ?? []).flatMap(row => {
    const dueDate = dueReminderDate(row, now)
    return dueDate ? [{ ...row, dueDate }] : []
  }).sort((a, b) => a.dueDate.localeCompare(b.dueDate) || (a.time ?? defaultMonthlyTime).localeCompare(b.time ?? defaultMonthlyTime))
}

export function nextReminderDate(row: MonthlyReminder, today: string) {
  let month = today.slice(0, 7)
  if (row.startMonth && row.startMonth > month) month = row.startMonth
  if (row.handledMonth && row.handledMonth >= month) month = shiftMonth(row.handledMonth, 1)
  if (monthlyReminderDate(month, row.dayOfMonth) < today) month = shiftMonth(month, 1)
  return monthlyReminderDate(month, row.dayOfMonth)
}
