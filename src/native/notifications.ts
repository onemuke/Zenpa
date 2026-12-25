import { Capacitor } from '@capacitor/core'
import { LocalNotifications } from '@capacitor/local-notifications'
import type { LocalNotificationSchema } from '@capacitor/local-notifications'
import { localDate, shiftDate, shiftMonth } from '../data/format'
import type { Snapshot } from '../data/model'
import { defaultMonthlyTime, monthlyReminderDate, nextReminderDate } from '../data/reminders'

const range = 100_000_000
type PlannedNotification = LocalNotificationSchema & { nextMonth?: Date }
export const notificationPermissionEvent = 'zenpa:notification-permission'

// 提醒设置页与前台同步可共用正在进行的权限查询。失败不当作用户撤销权限。
let checking: Promise<boolean> | undefined
export function notificationsEnabled() {
  return checking ??= LocalNotifications.checkPermissions()
    .then(status => status.display === 'granted')
    .finally(() => { checking = undefined })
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
let synced: { plan: PlannedNotification[]; signature: string; allowed: boolean; exact: boolean; checkedAt: number } | undefined

export function syncZenpaNotifications(plan: PlannedNotification[], refresh = false) {
  if (!Capacitor.isNativePlatform()) return
  const signature = synced?.plan === plan ? synced.signature : JSON.stringify(plan)
  reconcile = reconcile.then(async () => {
    // 没有提醒且已清理完旧计划时，切回前台无需跨桥查询。
    const previous = synced?.signature === signature ? synced : undefined
    if (previous && (!refresh || !plan.length)) return
    const allowed = await notificationsEnabled()
    const exact = allowed && (await LocalNotifications.checkExactNotificationSetting()).exact_alarm === 'granted'
    const now = new Date()
    const checkedAt = now.getTime()
    // 同一天也可能越过提醒时间，固定收支到点后要补排下一期。
    if (previous && previous.allowed === allowed && previous.exact === exact && checkedAt >= previous.checkedAt &&
      !plan.some(row => {
        const at = row.schedule?.at?.getTime()
        return at !== undefined && at > previous.checkedAt && at <= checkedAt
      })) return

    const state = { plan, signature, allowed, exact, checkedAt }
    const { notifications } = await LocalNotifications.getPending()
    const own = notifications.filter(row => row.id >= range && row.id < 4 * range)
    if (!allowed || !plan.length) {
      if (own.length) await LocalNotifications.cancel({ notifications: own.map(({ id }) => ({ id })) })
      synced = state
      return
    }
    const saved = new Map(notifications.map(row => [row.id, row.extra?.signature]))
    let awaitingDelivery = false
    const desired = new Map(plan.map(({ nextMonth, ...notification }) => {
      const sign = () => JSON.stringify([notification.title, notification.body, notification.schedule, notification.extra, exact])
      if (nextMonth && notification.schedule?.at && notification.schedule.at <= now) {
        // 系统有时延迟送达。保留尚在等待的本期，下次回前台再核对。
        if (saved.get(notification.id) === sign()) awaitingDelivery = true
        else notification.schedule = { at: nextMonth }
      }
      return [notification.id, { ...notification, isExactNotification: exact, extra: { ...notification.extra, signature: sign() } }]
    }))
    const stale = own.filter(row => desired.get(row.id)?.extra.signature !== row.extra?.signature)
    if (stale.length) await LocalNotifications.cancel({ notifications: stale.map(({ id }) => ({ id })) })
    const installed = new Set(notifications.filter(row => desired.get(row.id)?.extra.signature === row.extra?.signature).map(row => row.id))
    const next = [...desired.values()].filter(row => !installed.has(row.id) && (!row.schedule?.at || row.schedule.at > now))
    if (next.length) await LocalNotifications.schedule({ notifications: next })
    synced = awaitingDelivery ? undefined : state
  }).catch(() => {
    // 查询或写入失败后，下次同步必须重新核对系统中的实际计划。
    synced = undefined
  })
}
