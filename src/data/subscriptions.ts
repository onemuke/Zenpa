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

export const subscriptionPresetGroups = [
  { id: 'common', label: '常用' },
  { id: 'game', label: '游戏' },
  { id: 'ai', label: 'AI' },
  { id: 'media', label: '影音' },
  { id: 'life', label: '生活/贷款' },
] as const
export type SubscriptionPresetGroup = typeof subscriptionPresetGroups[number]['id']
type PresetCategoryGroup = Exclude<SubscriptionPresetGroup, 'common'>

export interface SubscriptionPreset {
  name: string
  icon: RecordIconId
  color: typeof iconCatalog[RecordIconId][2]
  currency: Currency
  period: Period
  group: PresetCategoryGroup
  common?: boolean
  amountMinor?: number
  categoryHint?: string
}

const presetServices: readonly (readonly [
  name: string, icon: RecordIconId, currency: Currency, period: Period, group: PresetCategoryGroup,
  amountMinor?: number, common?: boolean, categoryHint?: string,
])[] = [
  ['明日方舟', 'game', 'CNY', '30d', 'game', 3000, true, '数字游戏'],
  ['终末地', 'game', 'CNY', '30d', 'game', 3000, true, '数字游戏'],
  ['游戏月卡', 'game', 'CNY', '30d', 'game', 3000, false, '数字游戏'],
  ['游戏大月卡', 'game', 'CNY', '30d', 'game', 6800, false, '数字游戏'],
  ['PlayStation Plus', 'brand-playstation', 'USD', 12, 'game', 7999, false, '数字游戏'],
  ['Switch Online', 'brand-nintendo', 'USD', 12, 'game', 1999, false, '数字游戏'],
  ['Steam', 'brand-steam', 'CNY', 1, 'game', undefined, false, '数字游戏'],
  ['Claude', 'brand-claude', 'USD', 1, 'ai', 2000, true],
  ['ChatGPT', 'brand-chatgpt', 'USD', 1, 'ai', 2000, true],
  ['Google AI Pro', 'brand-gemini', 'USD', 1, 'ai', 1999],
  ['Cursor', 'brand-cursor', 'USD', 1, 'ai', 2000],
  ['Perplexity', 'brand-perplexity', 'USD', 1, 'ai', 2000],
  ['B站大会员', 'brand-bilibili', 'CNY', 1, 'media', 1500, true],
  ['QQ音乐', 'brand-qqmusic', 'CNY', 1, 'media', 1500],
  ['网易云音乐', 'brand-netease', 'CNY', 1, 'media', 1500],
  ['腾讯视频', 'brand-tencentvideo', 'CNY', 1, 'media', 2500],
  ['爱奇艺', 'brand-iqiyi', 'CNY', 1, 'media', 2500],
  ['微信读书', 'brand-weread', 'CNY', 1, 'media', 1900],
  ['YouTube', 'brand-youtube', 'USD', 1, 'media', 1399],
  ['Spotify', 'brand-spotify', 'USD', 1, 'media', 1199],
  ['Netflix', 'brand-netflix', 'USD', 1, 'media', 1549],
  ['房贷', 'home', 'CNY', 1, 'life', undefined, true, '居住'],
  ['车贷', 'car', 'CNY', 1, 'life', undefined, false, '养车'],
  ['消费分期', 'credit', 'CNY', 1, 'life'],
  ['房租', 'home', 'CNY', 1, 'life', undefined, false, '居住'],
  ['宽带话费', 'phone', 'CNY', 1, 'life', 5900],
  ['水电物业', 'zap', 'CNY', 1, 'life', undefined, false, '居住'],
  ['健身房', 'dumbbell', 'CNY', 1, 'life'],
]

export const subscriptionPresets: SubscriptionPreset[] = presetServices.map(
  ([name, icon, currency, period, group, amountMinor, common, categoryHint]) => ({
    name, icon, color: icon === 'phone' ? 'blue' as const : iconCatalog[icon][2],
    currency, period, group, amountMinor, common, categoryHint: group === 'ai' ? 'AI' : categoryHint,
  }),
)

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
