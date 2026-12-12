import { daysBetween } from './format'
import { MAIN_BOOK_ID } from './model'
import type { Category, GearItem, GearStatus } from './model'

export const gearStatusLabels: Record<GearStatus, string> = { using: '持有中', retired: '已淘汰', sold: '已出售' }

const purchases = [
  ['device', 'digital', '数码'], ['game', 'gaming', '游戏'], ['vehicle', 'travel', '交通'],
  ['home', 'home', '居住'], ['other', 'shopping', '购物'],
]

function matches(category: Category, bookId: string, id: string, name: string) {
  return category.id === (bookId === MAIN_BOOK_ID ? id : bookId + '-' + id) || category.name === name
}

export function gearKindForCategory(category: Category | undefined, bookId: string) {
  if (category?.type !== 'expense') return
  return purchases.find(([, id, name]) => matches(category, bookId, id, name))?.[0]
}

export function gearBillCategory(categories: Category[], bookId: string, kind: string, type: 'expense' | 'income') {
  if (type === 'income') {
    const resale = categories.find(row => row.type === type && matches(row, bookId, 'resale', '二手出售'))
    if (resale) return resale
  }
  const target = ['hardware', 'accessory', 'console'].includes(kind) ? 'device' : kind
  const [, id, name] = type === 'income' ? ['', 'income-other', '其他收入']
    : purchases.find(([key]) => key === target) ?? ['', 'expense-other', '其他支出']
  return categories.find(row => row.type === type && matches(row, bookId, id, name))
}

export function gearTotals(items: GearItem[]) {
  let invested = 0n
  let recovered = 0n
  let held = 0
  for (const item of items) {
    invested += BigInt(item.priceFen)
    recovered += BigInt(item.soldFen ?? 0)
    if (!item.parentId && item.status === 'using') held++
  }
  return { invested, recovered, held }
}

export function gearGroups(items: GearItem[]) {
  const groups = new Map<string, GearItem[]>()
  for (const item of items) {
    if (!item.parentId) continue
    const parts = groups.get(item.parentId) ?? []
    parts.push(item)
    groups.set(item.parentId, parts)
  }
  return groups
}

// 整体出售时，仍在组合内的配件跟随整机结算，卖价只记在整机上。
export function gearMetrics(item: GearItem, today: string, parts: GearItem[] = []) {
  const days = Math.max(1, daysBetween(item.purchaseDate, item.endDate ?? today))
  let current = item.priceFen
  let net = current - (item.soldFen ?? 0)
  let count = 0
  for (const part of parts) {
    net += part.priceFen - (part.soldFen ?? 0)
    if (part.status === 'using') {
      current += part.priceFen
      count++
    }
  }
  const dailyFen = Math.sign(net) * Math.round(Math.abs(net) / days)
  return { days, dailyFen, current, net, count }
}
