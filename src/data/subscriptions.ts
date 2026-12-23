import { daysBetween, daysInMonth, nextRenewal, shiftDate, shiftMonth, toCnyFen } from './format'
import { iconCatalog, iconKeys, isBrandIcon, isRecordIcon } from './icon-catalog'
import type { RecordIconId } from './icon-catalog'
import type { Category, Currency, Period, Renewal, Subscription } from './model'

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
  paidDate?: string
  paid: boolean
  amountFen: number
  amountMinor: number
  currency: Currency
  overdue: boolean
}

const monthIndex = (date: string) => Number(date.slice(0, 4)) * 12 + Number(date.slice(5, 7))

export function resumeDate(item: Subscription, today: string) {
  if (item.nextRenewalDate >= today) return item.nextRenewalDate
  if (typeof item.period === 'string') return nextRenewal(today, item.period, item.renewalDay)
  const months = monthIndex(today) - monthIndex(item.nextRenewalDate)
  const month = shiftMonth(item.nextRenewalDate.slice(0, 7), months - months % item.period)
  const candidate = month + '-' + String(Math.min(item.renewalDay, daysInMonth(month))).padStart(2, '0')
  return candidate >= today ? candidate : nextRenewal(candidate, item.period, item.renewalDay)
}

export function suggestedDue(item: Subscription, paidDate: string) {
  const next = item.nextRenewalDate
  if (paidDate >= next) return next
  if (typeof item.period === 'string') {
    const days = parseInt(item.period)
    return shiftDate(next, -Math.round(daysBetween(paidDate, next) / days) * days)
  }
  const offset = Math.floor((monthIndex(next) - monthIndex(paidDate)) / item.period) * item.period
  const month = shiftMonth(next.slice(0, 7), -offset)
  const atDay = (m: string) => m + '-' + String(Math.min(item.renewalDay, daysInMonth(m))).padStart(2, '0')
  const later = offset ? atDay(month) : next
  if (later <= paidDate || monthIndex(month) - monthIndex('0001-01') < item.period) return later
  const earlier = atDay(shiftMonth(month, -item.period))
  return daysBetween(earlier, paidDate) <= daysBetween(paidDate, later) ? earlier : later
}

export function subscriptionRank(subscription: Subscription, renewals: Renewal[], today: string) {
  let startedAt = subscription.startedAt
  for (const row of renewals) {
    if (row.subscriptionId === subscription.id && (!startedAt || row.paidDate < startedAt)) startedAt = row.paidDate
  }
  const until = subscription.stoppedAt ?? today
  const incomplete = startedAt && Number(until.slice(8)) < Math.min(Number(startedAt.slice(8)), daysInMonth(until.slice(0, 7)))
  const months = startedAt ? Math.max(0, monthIndex(until) - monthIndex(startedAt) - Number(incomplete)) : 0
  const rank = Math.max(1, Math.min(10, months))
  const isMax = rank === 10
  const tier = isMax ? 'max' : rank >= 8 ? 'gold' : rank >= 4 ? 'rare' : 'common'
  return { months, rank, isMax, tier, startedAt }
}

export function remainingPeriods(item: Subscription, paid: number) {
  const limit = item.totalPeriods === undefined ? Infinity : Math.max(0, item.totalPeriods - paid)
  const { endDate, nextRenewalDate, period, renewalDay } = item
  if (!endDate) return limit
  if (nextRenewalDate > endDate) return 0
  if (typeof period === 'string') return Math.min(limit, 1 + Math.floor(daysBetween(nextRenewalDate, endDate) / parseInt(period)))
  const months = monthIndex(endDate) - monthIndex(nextRenewalDate)
  const lastDay = Math.min(renewalDay, daysInMonth(endDate.slice(0, 7)))
  const beforeLast = months > 0 && months % period === 0 && Number(endDate.slice(8)) < lastDay
  return Math.min(limit, Math.floor(months / period) + (beforeLast ? 0 : 1))
}

export function monthSubscriptionEvents(subscriptions: Subscription[], renewals: Renewal[], month: string, today: string) {
  const byId = new Map(subscriptions.map(item => [item.id, item]))
  const paidCounts = new Map<string, number>()
  const events: SubscriptionEvent[] = []
  const firstDay = month + '-01'
  const monthLength = daysInMonth(month)
  for (const renewal of renewals) {
    const subscription = byId.get(renewal.subscriptionId)
    paidCounts.set(renewal.subscriptionId, (paidCounts.get(renewal.subscriptionId) ?? 0) + 1)
    const date = renewal.dueDate
    if (!subscription || !date.startsWith(month)) continue
    events.push({ id: renewal.id, subscription, date, paidDate: renewal.paidDate, paid: true, amountFen: renewal.amountFen,
      amountMinor: renewal.amountFen, currency: 'CNY', overdue: false })
  }
  for (const subscription of subscriptions) {
    if (subscription.status !== 'active') continue
    const { period, nextRenewalDate, renewalDay } = subscription
    const amountFen = toCnyFen(subscription.amountMinor, subscription.currency)
    const remaining = remainingPeriods(subscription, paidCounts.get(subscription.id) ?? 0)
    const addExpected = (date: string, cycle: number) => {
      if (cycle >= remaining) return
      const id = JSON.stringify([subscription.id, date])
      events.push({ id, subscription, date, paid: false, amountFen,
        amountMinor: subscription.amountMinor, currency: subscription.currency, overdue: date < today })
    }
    if (typeof period === 'string') {
      const days = parseInt(period)
      const daysFromStart = daysBetween(firstDay, nextRenewalDate)
      const cyclesBeforeMonth = Math.max(0, Math.ceil(-daysFromStart / days))
      const firstOffset = daysFromStart + cyclesBeforeMonth * days
      for (let offset = firstOffset; offset < monthLength; offset += days) addExpected(shiftDate(firstDay, offset), (offset - daysFromStart) / days)
      continue
    }
    const offset = monthIndex(month) - monthIndex(nextRenewalDate)
    if (offset < 0 || offset % period !== 0) continue
    addExpected(offset ? month + '-' + String(Math.min(renewalDay, monthLength)).padStart(2, '0') : nextRenewalDate, offset / period)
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

export function contractKind(name: string, icon: string) {
  if (/贷|分期|还款/.test(name)) return { action: '还款' }
  if (/房租|物业|水电|话费|宽带/.test(name)) return { action: '扣款' }
  const preset = subscriptionPresets.find(row => row.name === name.trim())
  if (preset?.group === 'game' || icon === 'game' || /游戏/.test(name)) return { action: '续费' }
  if (preset?.group === 'media' || preset?.group === 'ai' || (isRecordIcon(icon) && isBrandIcon(icon)) || /会员|订阅|月卡/.test(name)) return { action: '续费' }
  return { action: '扣款' }
}

export const subscriptionPresetGroups = [
  { id: 'all', label: '全部' },
  { id: 'ai', label: 'AI' },
  { id: 'media', label: '影音' },
  { id: 'game', label: '游戏' },
  { id: 'life', label: '生活' },
  { id: 'loan', label: '分期' },
] as const
export type SubscriptionPresetGroup = typeof subscriptionPresetGroups[number]['id']
type PresetCategoryGroup = Exclude<SubscriptionPresetGroup, 'all'>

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

export function presetCategory(categories: Category[], preset: SubscriptionPreset) {
  const find = (id: string) => categories.find(row => row.type === 'expense' && !row.disabled && row.id === id)
  const category = find(preset.categoryHint ?? 'services')
    ?? (preset.group === 'game' ? find('game') : undefined)
    ?? find('services') ?? categories.find(row => row.type === 'expense' && !row.disabled)
  let project: string | undefined
  if (preset.group === 'game') {
    const monthlyCard = preset.period === '30d'
    project = category?.id === 'game' ? (monthlyCard ? 'game-topup' : 'game-digital')
      : (monthlyCard ? 'digital-game-2' : 'digital-game-4')
  } else if (preset.group === 'ai') {
    project = category?.id === 'ai' ? 'ai-0' : 'services-ai'
  } else if (preset.group === 'media') {
    project = 'services-media'
  } else if (preset.categoryHint === 'car') {
    project = 'vehicle-loan'
  } else if (preset.name === '房租') {
    project = 'home-rent'
  }
  return { categoryId: category?.id ?? '', itemId: category?.items?.find(row => row.id === project && !row.disabled)?.id }
}

const presetServices: readonly (readonly [
  name: string, icon: RecordIconId, currency: Currency, period: Period, group: PresetCategoryGroup,
  amountMinor?: number, common?: boolean, categoryHint?: string,
])[] = [
  ['游戏月卡', 'game', 'CNY', '30d', 'game', 3000, true, 'digital-game'],
  ['游戏大月卡', 'game', 'CNY', '30d', 'game', 6800, false, 'digital-game'],
  ['PlayStation Plus', 'brand-playstation', 'USD', 12, 'game', undefined, false, 'digital-game'],
  ['Switch Online', 'brand-nintendo', 'USD', 12, 'game', undefined, false, 'digital-game'],
  ['Steam', 'brand-steam', 'CNY', 1, 'game', undefined, false, 'digital-game'],
  ['Claude Pro', 'brand-claude', 'USD', 1, 'ai', 2000, true],
  ['ChatGPT Plus', 'brand-chatgpt', 'USD', 1, 'ai', 2000, true],
  ['Google AI Pro', 'brand-gemini', 'USD', 1, 'ai', 1999],
  ['Perplexity Pro', 'brand-perplexity', 'USD', 1, 'ai', 2000],
  ['B站大会员', 'brand-bilibili', 'CNY', 1, 'media', 1500, true],
  ['QQ音乐', 'brand-qqmusic', 'CNY', 1, 'media', 1500],
  ['网易云音乐', 'brand-netease', 'CNY', 1, 'media', 1500],
  ['腾讯视频', 'brand-tencentvideo', 'CNY', 1, 'media', 2500],
  ['爱奇艺', 'brand-iqiyi', 'CNY', 1, 'media', 2500],
  ['微信读书', 'brand-weread', 'CNY', 1, 'media', 1900],
  ['YouTube', 'brand-youtube', 'USD', 1, 'media', 1599],
  ['Spotify', 'brand-spotify', 'USD', 1, 'media', 1299],
  ['Netflix', 'brand-netflix', 'USD', 1, 'media', 1999],
  ['房贷', 'home', 'CNY', 1, 'loan', undefined, true, 'home'],
  ['车贷', 'car', 'CNY', 1, 'loan', undefined, false, 'car'],
  ['消费分期', 'credit', 'CNY', 1, 'loan'],
  ['房租', 'home', 'CNY', 1, 'life', undefined, false, 'home'],
  ['宽带话费', 'phone', 'CNY', 1, 'life', 5900],
  ['水电物业', 'zap', 'CNY', 1, 'life', undefined, false, 'home'],
  ['健身房', 'dumbbell', 'CNY', 1, 'life'],
]

export const subscriptionPresets: SubscriptionPreset[] = presetServices.map(
  ([name, icon, currency, period, group, amountMinor, common, categoryHint]) => ({
    name, icon, color: icon === 'phone' ? 'blue' as const : iconCatalog[icon][2],
    currency, period, group, amountMinor, common, categoryHint: group === 'ai' ? 'ai' : categoryHint,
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
