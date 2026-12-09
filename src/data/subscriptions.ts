import { accountBalances, creditPosition } from './balances'
import { daysBetween, daysInMonth, toCnyFen } from './format'
import { iconCatalog, iconKeys, isBrandIcon } from './icon-catalog'
import type { RecordIconId } from './icon-catalog'
import type { Account, Bill, Currency, Period, Renewal, Subscription, Transfer } from './model'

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

export function monthSubscriptionEvents(subscriptions: Subscription[], renewals: Renewal[], month: string, today: string) {
  const byId = new Map(subscriptions.map(item => [item.id, item]))
  const confirmed = new Set(renewals.map(row => JSON.stringify([row.subscriptionId, row.dueDate])))
  const events: SubscriptionEvent[] = []
  for (const renewal of renewals) {
    const subscription = byId.get(renewal.subscriptionId)
    const date = renewal.dueDate.startsWith(month) ? renewal.dueDate : renewal.paidDate
    if (!subscription || !date.startsWith(month)) continue
    events.push({ id: renewal.id, subscription, date, paid: true, amountFen: renewal.amountFen,
      amountMinor: subscription.amountMinor, currency: subscription.currency, overdue: false })
  }
  for (const subscription of subscriptions) {
    if (subscription.status !== 'active') continue
    const offset = monthIndex(month) - monthIndex(subscription.nextRenewalDate)
    if (offset < 0 || offset % subscription.period !== 0) continue
    const date = offset ? month + '-' + String(Math.min(subscription.renewalDay, daysInMonth(month))).padStart(2, '0') : subscription.nextRenewalDate
    const id = JSON.stringify([subscription.id, date])
    if (confirmed.has(id)) continue
    events.push({ id, subscription, date, paid: false, amountFen: toCnyFen(subscription.amountMinor, subscription.currency),
      amountMinor: subscription.amountMinor, currency: subscription.currency, overdue: date < today })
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

export function accountSubscriptionCoverage(subscriptions: Subscription[], accounts: Account[], bills: Bill[],
  transfers: Transfer[], renewals: Renewal[], month: string, today: string) {
  const activeAccounts = new Set(subscriptions.filter(item => item.status === 'active').map(item => item.accountId))
  const balances = accountBalances(accounts, bills, transfers, today)
  const events = monthSubscriptionEvents(subscriptions, renewals, month, today).filter(event => !event.paid)
  return accounts.filter(account => activeAccounts.has(account.id)).map(account => {
    const balance = balances.get(account.id) ?? 0n
    const pending = events.filter(event => event.subscription.accountId === account.id)
    const pendingFen = monthSubscriptionSummary(pending).pendingFen
    const available = account.type === 'credit' ? creditPosition(account, balance).available : balance
    const shortfallFen = pendingFen > 0 && available !== undefined && available < BigInt(pendingFen)
      ? BigInt(pendingFen) - available : 0n
    let cumulative = 0n
    const firstShortfallDate = pending.find(event => {
      cumulative += BigInt(event.amountFen)
      return available !== undefined && cumulative > available
    })?.date
    return { account, balance, available, pendingFen, firstPendingDate: pending[0]?.date, shortfallFen, firstShortfallDate }
  })
}

const presetServices = [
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
