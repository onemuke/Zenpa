import { daysBetween } from './format'
import { MAIN_BOOK_ID } from './model'
import type { Category, GearItem, GearKind, GearStatus } from './model'

export const gearKindLabels: Record<GearKind, string> = { game: '游戏卡带', device: '电子设备' }
export const gearStatusLabels: Record<GearStatus, string> = { using: '在用', idle: '吃灰', sold: '已出' }
export const gearIcons = { game: 'game', device: 'laptop' } as const
const purchaseCategories = {
  game: { id: 'gaming', name: '游戏' },
  device: { id: 'digital', name: '数码' },
}
const saleCategory = { id: 'income-other', name: '其他收入' }

export function gearKindForCategory(category: Category | undefined, bookId: string): GearKind | undefined {
  if (category?.type !== 'expense') return
  const prefix = bookId === MAIN_BOOK_ID ? '' : bookId + '-'
  if (category.id === prefix + purchaseCategories.game.id) return 'game'
  if (category.id === prefix + purchaseCategories.device.id) return 'device'
  if (category.name === purchaseCategories.game.name) return 'game'
  if (category.name === purchaseCategories.device.name) return 'device'
}

export function gearBillCategory(categories: Category[], bookId: string, kind: GearKind, type: 'expense' | 'income') {
  const target = type === 'expense' ? purchaseCategories[kind] : saleCategory
  const id = bookId === MAIN_BOOK_ID ? target.id : bookId + '-' + target.id
  return categories.find(row => row.type === type && row.id === id)
    ?? categories.find(row => row.type === type && row.name === target.name)
}

export function gearTotals(items: GearItem[]) {
  let invested = 0n
  let recovered = 0n
  const counts = { using: 0, idle: 0, sold: 0 }
  for (const item of items) {
    invested += BigInt(item.priceFen)
    if (item.status === 'sold') recovered += BigInt(item.soldFen ?? 0)
    counts[item.status]++
  }
  return { invested, recovered, net: invested - recovered, counts }
}

export function gearMetrics(item: GearItem, today: string) {
  const end = item.status === 'sold' ? item.soldDate ?? today : today
  const days = Math.max(1, daysBetween(item.purchaseDate, end))
  const net = item.priceFen - (item.status === 'sold' ? item.soldFen ?? 0 : 0)
  const dailyFen = Math.sign(net) * Math.round(Math.abs(net) / days)
  return { days, dailyFen }
}
