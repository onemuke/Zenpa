import { Capacitor } from '@capacitor/core'
import { LocalNotifications } from '@capacitor/local-notifications'
import type { LocalNotificationSchema } from '@capacitor/local-notifications'
import { localDate, shiftDate, shiftMonth } from '../data/format'
import type { Snapshot } from '../data/model'
import { defaultMonthlyTime, monthlyReminderDate, nextReminderDate } from '../data/reminders'

const range = 100_000_000
type PlannedNotification = LocalNotificationSchema & { nextMonth?: Date }
export const notificationPermissionEvent = 'zenpa:notification-permission'

export async function notificationsEnabled() {
  const status = await LocalNotifications.checkPermissions().catch(() => undefined)
  return status?.display === 'granted'
}

export async function requestZenpaNotifications(notify: (text: string) => void) {
  if (!Capacitor.isNativePlatform()) return
  try {
    const current = await LocalNotifications.checkPermissions()
    const { display } = current.display.startsWith('prompt') ? await LocalNotifications.requestPermissions() : current
    if (display !== 'granted') notify('请在系统设置中开启钱波通知')
    window.dispatchEvent(new Event(notificationPermissionEvent))
  } catch {
    notify('请在系统设置中检查钱波通知')
  }
}

function notificationId(group: number, key: string, used: Set<number>) {
  let hash = 2166136261
  for (let index = 0; index < key.length; index++) hash = Math.imul(hash ^ key.charCodeAt(index), 16777619)
  let slot = (hash >>> 0) % range
  while (used.has(group * range + slot)) slot = (slot + 1) % range
  const id = group * range + slot
  used.add(id)
  return id
}

export function notificationPlan(data: Pick<Snapshot, 'settings' | 'subscriptions'> & { dayStats: readonly { date: string }[] }, now: Date | string) {
  const today = typeof now === 'string' ? now : localDate(now)
  const reminder = data.settings.reminder
  const used = new Set<number>()
  const plan: PlannedNotification[] = []
  const at = (day: string, time: string) => new Date(day + 'T' + time + ':00')
  if (reminder.enabledSince) {
    const recorded = new Set<string>()
    for (let i = data.dayStats.length - 1; i >= 0 && data.dayStats[i].date >= today; i--) {
      recorded.add(data.dayStats[i].date)
    }
    for (let offset = 0; offset < 7; offset++) {
      const date = shiftDate(today, offset)
      if (recorded.has(date) || date === reminder.dailyDismissedOn || date < reminder.enabledSince) continue
      plan.push({
        id: notificationId(1, date, used),
        title: '每日记账提醒', body: '记一笔今天的收支',
        schedule: { at: at(date, reminder.time) }, extra: { route: 'ledger' },
      })
    }
  }
  for (const reminderRow of [...(reminder.schedules ?? [])].sort((a, b) => a.id.localeCompare(b.id))) {
    if (!reminderRow.enabled) continue
    const time = reminderRow.time ?? defaultMonthlyTime
    const day = nextReminderDate(reminderRow, today)
    const nextMonthDay = monthlyReminderDate(shiftMonth(day.slice(0, 7), 1), reminderRow.dayOfMonth)
    plan.push({
      id: notificationId(2, reminderRow.id, used),
      title: '固定收支提醒', body: '今天记得记录「' + reminderRow.title + '」',
      schedule: { at: at(day, time) }, nextMonth: at(nextMonthDay, time), extra: { route: 'ledger' },
    })
  }
  for (const item of [...data.subscriptions].sort((a, b) => a.id.localeCompare(b.id))) {
    if (item.status !== 'active') continue
    const planned = shiftDate(item.nextRenewalDate, -item.reminderDays)
    const day = planned < today && item.nextRenewalDate >= today ? item.nextRenewalDate : planned
    if (day < today) continue
    const daysLeft = day === item.nextRenewalDate ? 0 : item.reminderDays
    plan.push({
      id: notificationId(3, item.id, used),
      title: '契约到期提醒', body: '「' + item.name + '」' + (daysLeft ? '将在 ' + daysLeft + ' 天后扣款' : '今天扣款'),
      schedule: { at: at(day, '09:30') }, extra: { route: 'subscriptions', subscriptionId: item.id },
    })
  }
  return plan
}

let reconcile = Promise.resolve()
let lastPlan = ''
export function syncZenpaNotifications(plan: PlannedNotification[], force = false) {
  if (!Capacitor.isNativePlatform()) return
  const signature = JSON.stringify(plan)
  if (!force && signature === lastPlan) return
  lastPlan = signature
  reconcile = reconcile.then(async () => {
    const { display } = await LocalNotifications.checkPermissions()
    if (display !== 'granted') {
      const { notifications } = await LocalNotifications.getPending().catch(() => ({ notifications: [] }))
      const own = notifications.filter(row => row.id >= range && row.id < 4 * range)
      if (own.length) await LocalNotifications.cancel({ notifications: own.map(({ id }) => ({ id })) }).catch(() => {})
      return
    }
    const [{ exact_alarm }, { notifications }] = await Promise.all([
      LocalNotifications.checkExactNotificationSetting(), LocalNotifications.getPending(),
    ])
    const exact = exact_alarm === 'granted'
    const now = new Date()
    const saved = new Map(notifications.map(row => [row.id, row.extra?.signature]))
    const desired = new Map(plan.map(({ nextMonth, ...notification }) => {
      const sign = () => JSON.stringify([notification.title, notification.body, notification.schedule, notification.extra, exact])
      if (nextMonth && notification.schedule?.at && notification.schedule.at <= now && saved.get(notification.id) !== sign()) {
        notification.schedule = { at: nextMonth }
      }
      return [notification.id, { ...notification, isExactNotification: exact, extra: { ...notification.extra, signature: sign() } }]
    }))
    const stale = notifications.filter(row => row.id >= range && row.id < 4 * range &&
      desired.get(row.id)?.extra.signature !== row.extra?.signature)
    if (stale.length) await LocalNotifications.cancel({ notifications: stale.map(({ id }) => ({ id })) })
    const installed = new Set(notifications.filter(row => desired.get(row.id)?.extra.signature === row.extra?.signature).map(row => row.id))
    const next = [...desired.values()].filter(row => !installed.has(row.id) && (!row.schedule?.at || row.schedule.at > now))
    if (next.length) await LocalNotifications.schedule({ notifications: next })
  }).catch(() => {
    if (lastPlan === signature) lastPlan = ''
  })
}
