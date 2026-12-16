import { daysInMonth, localDate } from './format'
import type { Bill, MonthlyReminder, ReminderSettings } from './model'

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

export function dailyReminder(settings: ReminderSettings, bills: Bill[], now: Date) {
  const today = localDate(now)
  if (!settings.enabledSince || settings.enabledSince > today || bills.some(bill => bill.date === today)) return undefined

  const yesterday = new Date(today + 'T00:00:00Z')
  yesterday.setUTCDate(yesterday.getUTCDate() - 1)
  const missedDate = yesterday.toISOString().slice(0, 10)
  const time = localTime(now)
  const dueToday = time >= settings.time && settings.dailyDismissedOn !== today
  const dueMissed = missedDate >= settings.enabledSince && settings.missedDismissedOn !== today
    && !bills.some(bill => bill.date === missedDate)
  if (!dueToday && !dueMissed) return undefined
  return { today, dueToday, missedDate: dueMissed ? missedDate : undefined }
}

export function monthlyReminderDate(month: string, dayOfMonth: number) {
  const day = Math.min(dayOfMonth, daysInMonth(month))
  return month + '-' + String(day).padStart(2, '0')
}

export function dueMonthlyReminders(settings: ReminderSettings, now: Date) {
  const today = localDate(now)
  const month = today.slice(0, 7)
  const current = today + 'T' + localTime(now)
  return (settings.schedules ?? [])
    .filter(row => row.enabled && row.handledMonth !== month
      && current >= monthlyReminderDate(month, row.dayOfMonth) + 'T' + (row.time ?? defaultMonthlyTime))
    .sort(compareReminders)
}
