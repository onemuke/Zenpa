import { localDate } from './format'
import type { Bill, ReminderSettings } from './model'

export const defaultReminder: ReminderSettings = { time: '21:00', enabledSince: null }

export function validReminderTime(value: unknown): value is string {
  return typeof value === 'string' && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value)
}

export function dailyReminder(settings: ReminderSettings, bills: Bill[], now: Date) {
  const today = localDate(now)
  if (!settings.enabledSince || settings.enabledSince > today || bills.some(bill => bill.date === today)) return undefined

  const yesterday = new Date(today + 'T00:00:00Z')
  yesterday.setUTCDate(yesterday.getUTCDate() - 1)
  const missedDate = yesterday.toISOString().slice(0, 10)
  const time = String(now.getHours()).padStart(2, '0') + ':' + String(now.getMinutes()).padStart(2, '0')
  const dueToday = time >= settings.time && settings.dailyDismissedOn !== today
  const dueMissed = missedDate >= settings.enabledSince && settings.missedDismissedOn !== today
    && !bills.some(bill => bill.date === missedDate)
  if (!dueToday && !dueMissed) return undefined
  return { today, dueToday, missedDate: dueMissed ? missedDate : undefined }
}
