import { daysBetween, daysInMonth, shiftDate, shiftMonth, toCnyFen } from './format'
import { iconCatalog, iconKeys, isBrandIcon } from './icon-catalog'
import type { RecordIconId } from './icon-catalog'
import type { Currency, Period, Renewal, Subscription } from './model'

export function trialNotice(item: Subscription, renewals: Renewal[], today: string) {
  if (!item.trialEndDate || renewals.some(row => row.subscriptionId === item.id
    && (row.dueDate >= item.trialEndDate || row.paidDate >= item.trialEndDate))) return false
  return daysBetween(today, item.trialEndDate) <= item.reminderDays
}

export function attentionNeeded(item: Subscription, renewals: Renewal[], today: string) {
  return item.status === 'active'
    && (daysBetween(today, item.nextRenewalDate) <= item.reminderDays || trialNotice(item, renewals, today))
}

export function countdown(days: number) {
  if (days < 0) return `已逾期 ${-days} 天`
  return days === 0 ? '今天续费' : `${days} 天后`
}

export interface SubscriptionEvent {
  id: string
  subscription: Subscription
  date: string
  paid: boolean
  amountFen: number
  amountMinor: number
  currency: Currency
  overdue: boolean
}

const monthIndex = (date: string) => Number(date.slice(0, 4)) * 12 + Number(date.slice(5, 7))

export function annualizeSubscriptionFen(amountFen: number, period: Period) {
  return Math.round(period === '30d' ? amountFen * 365 / 30 : amountFen * (12 / period))
}

export function subscriptionRank(subscription: Subscription, renewals: Renewal[], today: string) {
  let startedAt = subscription.startedAt
  if (!startedAt) {
    for (const { subscriptionId, dueDate, paidDate } of renewals) {
      if (subscriptionId !== subscription.id) continue
      const date = dueDate < paidDate ? dueDate : paidDate
      if (!startedAt || date < startedAt) startedAt = date
    }
  }
  if (!startedAt) {
    const { period, nextRenewalDate, renewalDay } = subscription
    if (period === '30d') {
      startedAt = shiftDate(nextRenewalDate, -Math.min(30, daysBetween('0001-01-01', nextRenewalDate)))
    } else {
      const nextMonth = nextRenewalDate.slice(0, 7)
      const month = shiftMonth(nextMonth, -Math.min(period, monthIndex(nextMonth) - monthIndex('0001-01')))
      startedAt = month + '-' + String(Math.min(renewalDay, daysInMonth(month))).padStart(2, '0')
    }
  }
  const months = Math.max(1, monthIndex(today) - monthIndex(startedAt))
  const rank = Math.min(10, months)
  const isMax = rank === 10
  const tier = isMax ? 'max' : rank >= 8 ? 'gold' : rank >= 4 ? 'rare' : 'common'
  return { months, rank, isMax, tier }
}

export function monthSubscriptionEvents(subscriptions: Subscription[], renewals: Renewal[], month: string, today: string) {
  const byId = new Map(subscriptions.map(item => [item.id, item]))
  const confirmed = new Set(renewals.map(row => JSON.stringify([row.subscriptionId, row.dueDate])))
  const events: SubscriptionEvent[] = []
  const firstDay = month + '-01'
  const monthLength = daysInMonth(month)
  for (const renewal of renewals) {
    const subscription = byId.get(renewal.subscriptionId)
    const date = renewal.dueDate.startsWith(month) ? renewal.dueDate : renewal.paidDate
    if (!subscription || !date.startsWith(month)) continue
    events.push({ id: renewal.id, subscription, date, paid: true, amountFen: renewal.amountFen,
      amountMinor: subscription.amountMinor, currency: subscription.currency, overdue: false })
  }
  for (const subscription of subscriptions) {
    if (subscription.status !== 'active') continue
    const { period, nextRenewalDate, renewalDay } = subscription
    const amountFen = toCnyFen(subscription.amountMinor, subscription.currency)
    const addExpected = (date: string) => {
      const id = JSON.stringify([subscription.id, date])
      if (confirmed.has(id)) return
      events.push({ id, subscription, date, paid: false, amountFen,
        amountMinor: subscription.amountMinor, currency: subscription.currency, overdue: date < today })
    }
    if (period === '30d') {
      const daysFromStart = daysBetween(firstDay, nextRenewalDate)
      const cyclesBeforeMonth = Math.max(0, Math.ceil(-daysFromStart / 30))
      const firstOffset = daysFromStart + cyclesBeforeMonth * 30
      for (let offset = firstOffset; offset < monthLength; offset += 30) addExpected(shiftDate(firstDay, offset))
      continue
    }
    const offset = monthIndex(month) - monthIndex(nextRenewalDate)
    if (offset < 0 || offset % period !== 0) continue
    addExpected(offset ? month + '-' + String(Math.min(renewalDay, monthLength)).padStart(2, '0') : nextRenewalDate)
  }
  return events.sort((a, b) => a.date.localeCompare(b.date) || a.subscription.name.localeCompare(b.subscription.name, 'zh-CN'))
}

export function monthSubscriptionSummary(events: SubscriptionEvent[]) {
  let paidFen = 0
  let pendingFen = 0
  let paidCount = 0
  for (const event of events) {
    if (event.paid) { paidFen += event.amountFen; paidCount++ }
    else pendingFen += event.amountFen
  }
  return { totalFen: paidFen + pendingFen, paidFen, pendingFen, totalCount: events.length,
    paidCount, pendingCount: events.length - paidCount }
}

export function upcomingTickets(subscriptions: Subscription[], renewals: Renewal[], today: string) {
  return subscriptions.filter(item => item.status === 'active')
    .sort((a, b) => a.nextRenewalDate.localeCompare(b.nextRenewalDate) || a.name.localeCompare(b.name, 'zh-CN'))
    .map(subscription => {
      const daysUntil = daysBetween(today, subscription.nextRenewalDate)
      return { subscription, daysUntil, amountFen: toCnyFen(subscription.amountMinor, subscription.currency),
        due: daysUntil <= 0, trial: trialNotice(subscription, renewals, today) }
    })
}

const presetServices = [
  ['游戏月卡', 'game', 'CNY', '30d'],
  ['Claude', 'brand-claude', 'USD', 1],
  ['ChatGPT', 'brand-chatgpt', 'USD', 1],
  ['Google AI Pro', 'brand-gemini', 'USD', 1],
  ['PlayStation Plus', 'brand-playstation', 'USD', 12],
  ['Nintendo Switch Online', 'brand-nintendo', 'USD', 12],
  ['YouTube', 'brand-youtube', 'USD', 1],
  ['Spotify', 'brand-spotify', 'USD', 1],
  ['GitHub', 'brand-github', 'USD', 1],
  ['X', 'brand-x', 'USD', 1],
  ['Netflix', 'brand-netflix', 'USD', 1],
  ['Apple iCloud', 'brand-apple', 'CNY', 1],
  ['B站大会员', 'brand-bilibili', 'CNY', 1],
  ['QQ音乐', 'brand-qqmusic', 'CNY', 1],
  ['微信读书', 'brand-weread', 'CNY', 1],
  ['宽带话费', 'phone', 'CNY', 1],
  ['腾讯视频', 'brand-tencentvideo', 'CNY', 1],
] as const satisfies readonly (readonly [string, RecordIconId, Currency, Period])[]

export const subscriptionPresets = presetServices.map(([name, icon, currency, period]) => ({
  name, icon, color: icon === 'phone' ? 'blue' as const : iconCatalog[icon][2], currency, period,
}))

const brandAliases = iconKeys.filter(isBrandIcon).map(icon => ({
  icon,
  color: iconCatalog[icon][2],
  aliases: iconCatalog[icon][3].split('|').map(alias =>
    /^[a-z0-9 ]+$/.test(alias) ? new RegExp(`(^|[^a-z0-9])${alias}($|[^a-z0-9])`) : alias),
}))

export function subscriptionAppearance(name: string) {
  const normalized = name.normalize('NFKC').trim().toLowerCase().replace(/\s+/g, ' ')
  const preset = subscriptionPresets.find(row => row.name.toLowerCase() === normalized)
  if (preset) return { icon: preset.icon, color: preset.color }
  const brand = brandAliases.find(row => row.aliases.some(alias => typeof alias === 'string' ? normalized.includes(alias) : alias.test(normalized)))
  return brand ? { icon: brand.icon, color: brand.color } : { icon: 'repeat' as const, color: undefined }
}
