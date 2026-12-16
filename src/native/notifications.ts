import { Capacitor } from '@capacitor/core'
import { LocalNotifications } from '@capacitor/local-notifications'
import type { LocalNotificationSchema } from '@capacitor/local-notifications'
import { localDate, shiftDate, shiftMonth } from '../data/format'
import type { Snapshot } from '../data/model'
import { monthlyReminderDate } from '../data/reminders'

const range = 100_000_000
type PlannedNotification = LocalNotificationSchema & { nextMonth?: Date }
export const notificationPermissionEvent = 'zenpa:notification-permission'

export interface NotificationDiagnostics {
  display: 'granted' | 'denied' | 'prompt'
  exact: boolean
}

export async function checkNotificationDiagnostics(): Promise<NotificationDiagnostics | undefined> {
  if (!Capacitor.isNativePlatform()) return undefined
  try {
    const [{ display }, { exact_alarm }] = await Promise.all([
      LocalNotifications.checkPermissions(),
      LocalNotifications.checkExactNotificationSetting(),
    ])
    return {
      display: display === 'granted' ? 'granted' : display.startsWith('prompt') ? 'prompt' : 'denied',
      exact: exact_alarm === 'granted',
    }
  } catch {
    return undefined
  }
}

export async function sendTestNotification(notify: (text: string) => void) {
  if (!Capacitor.isNativePlatform()) return
  try {
    const current = await LocalNotifications.checkPermissions()
    const { display } = current.display.startsWith('prompt') ? await LocalNotifications.requestPermissions() : current
    if (display !== 'granted') {
      notify('请先在系统设置中开启钱波通知权限')
      return
    }
    await LocalNotifications.schedule({
      notifications: [{
        id: 99_999_901,
        title: '钱波通知测试',
        body: '通知通道正常，到期日程与契约会按时提醒你',
        schedule: { at: new Date(Date.now() + 1200) },
        extra: { route: 'ledger' },
      }],
    })
    notify('测试通知已发出，请留意状态栏')
    window.dispatchEvent(new Event(notificationPermissionEvent))
  } catch {
    notify('发送失败，请检查系统通知权限')
  }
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

export function notificationPlan(data: Pick<Snapshot, 'settings' | 'subscriptions'>, bookId: string, now: Date | string) {
  const today = typeof now === 'string' ? now : localDate(now)
  const month = today.slice(0, 7)
  const reminder = data.settings.reminder
  const [hour, minute] = reminder.time.split(':').map(Number)
  const used = new Set<number>()
  const plan: PlannedNotification[] = []
  const at = (day: string, time: string) => new Date(day + 'T' + time + ':00')
  if (reminder.enabledSince) {
    plan.push({
      id: notificationId(1, bookId, used),
      title: '每日记账提醒', body: '记一笔今天的收支',
      schedule: { on: { hour, minute, second: 0 } }, extra: { route: 'ledger' },
    })
  }
  for (const reminderRow of [...(reminder.schedules ?? [])].sort((a, b) => a.id.localeCompare(b.id))) {
    if (!reminderRow.enabled) continue
    const time = reminder.enabledSince ? reminder.time : '09:30'
    const nextMonthDay = monthlyReminderDate(shiftMonth(month, 1), reminderRow.dayOfMonth)
    let day = monthlyReminderDate(month, reminderRow.dayOfMonth)
    if (day < today || reminderRow.handledMonth === month) day = nextMonthDay
    plan.push({
      id: notificationId(2, bookId + ':' + reminderRow.id, used),
      title: '固定日程提醒', body: '今天记得记录「' + reminderRow.title + '」',
      schedule: { at: at(day, time) }, nextMonth: at(nextMonthDay, time), extra: { route: 'ledger' },
    })
  }
  for (const item of [...data.subscriptions].sort((a, b) => a.id.localeCompare(b.id))) {
    if (item.status !== 'active') continue
    const day = shiftDate(item.nextRenewalDate, -item.reminderDays)
    if (day < today) continue
    plan.push({
      id: notificationId(3, bookId + ':' + item.id, used),
      title: '契约到期提醒', body: '「' + item.name + '」' + (item.reminderDays ? '将在 ' + item.reminderDays + ' 天后扣款' : '今天扣款'),
      schedule: { at: at(day, '09:30') }, extra: { route: 'subscriptions' },
    })
  }
  return plan
}

let reconcile = Promise.resolve()
export function syncZenpaNotifications(plan: PlannedNotification[]) {
  if (!Capacitor.isNativePlatform()) return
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
      const sign = () => JSON.stringify([notification.title, notification.body, notification.schedule, exact])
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
  }).catch(() => { /* Reconcile on the next update or resume. */ })
}
