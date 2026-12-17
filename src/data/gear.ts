import { daysBetween } from './format'
import { MAIN_BOOK_ID } from './model'
import type { Bill, Category, GearItem, GearStatus, Snapshot } from './model'

export const gearStatusLabels: Record<GearStatus, string> = { using: '持有中', retired: '已淘汰', sold: '已出售' }

export const specialGearKinds = new Set(['computer', 'hardware', 'game', 'vehicle'])

const purchases = [
  ['device', 'digital', '数码'], ['game', 'gaming', '实体游戏'], ['vehicle', 'car', '养车'],
  ['home', 'home', '居住'], ['other', 'shopping', '杂物'],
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
  const target = ['computer', 'hardware', 'accessory', 'console'].includes(kind) ? 'device' : kind
  const [, id, name] = type === 'income' ? ['', 'income-other', '其他']
    : purchases.find(([key]) => key === target) ?? ['', 'expense-other', '其他']
  return categories.find(row => row.type === type && matches(row, bookId, id, name))
}

export function gearTotals(items: GearItem[], costs = new Map<string, VehicleCosts>()) {
  let invested = 0n
  let recovered = 0n
  let held = 0
  for (const item of items) {
    invested += BigInt(item.priceFen) + BigInt(costs.get(item.id)?.total ?? 0)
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
export function gearMetrics(item: GearItem, today: string, parts: GearItem[] = [], running = 0) {
  const days = Math.max(1, daysBetween(item.purchaseDate, item.endDate ?? today))
  let current = item.priceFen + running
  let net = current - (item.soldFen ?? 0)
  let count = 0
  for (const part of parts) {
    net += part.priceFen - (part.soldFen ?? 0)
    if (part.status === 'using') {
      current += part.priceFen
      count++
    }
  }
  const dailyFen = item.kind === 'vehicle' ? Math.round(running / days) : Math.sign(net) * Math.round(Math.abs(net) / days)
  const monthlyRunning = Math.round(running / Math.max(1, days * 12 / 365))
  return { days, dailyFen, monthlyRunning, current, net, count }
}

export interface VehicleCosts {
  total: number
  groups: Map<string, { icon?: string; bills: Bill[] }>
}

export function vehicleCosts(data: Snapshot, today: string) {
  const costs = new Map<string, VehicleCosts>()
  const vehicles = data.gear.filter(row => row.kind === 'vehicle')
  const car = data.categories.find(row => gearKindForCategory(row, MAIN_BOOK_ID) === 'vehicle')
  if (!vehicles.length || !car) return costs
  const items = new Map(car.items?.map(row => [row.id, row]))
  for (const bill of data.bills) {
    if (bill.categoryId !== car.id || bill.type !== 'expense' || bill.date > today) continue
    const project = items.get(bill.itemId ?? '')
    // 成交总价已包含首付及贷款本金，只累计明确的用车项目。
    if (!project || ['购车', '车贷'].includes(project.name) || bill.itemId === 'vehicle-purchase' || bill.itemId === 'vehicle-loan') continue
    const matches = vehicles.filter(row => row.purchaseDate <= bill.date && (!row.endDate || row.endDate >= bill.date))
    if (matches.length !== 1 || matches[0].purchaseBillIds?.includes(bill.id)) continue
    const id = matches[0].id
    const cost: VehicleCosts = costs.get(id) ?? { total: 0, groups: new Map() }
    const group = cost.groups.get(project.name) ?? { icon: project.icon, bills: [] }
    group.bills.push(bill)
    cost.groups.set(project.name, group)
    cost.total += bill.amountFen
    costs.set(id, cost)
  }
  return costs
}

export function vehicleExpenses(costs?: VehicleCosts, month?: string) {
  const groups = [...(costs?.groups ?? [])].map(([name, group]) => {
    const bills = group.bills.filter(row => !month || row.date.startsWith(month))
      .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt))
    return { name, icon: group.icon, bills, amount: bills.reduce((sum, row) => sum + row.amountFen, 0) }
  }).filter(group => group.bills.length).sort((a, b) => b.amount - a.amount)
  return { groups, total: groups.reduce((sum, group) => sum + group.amount, 0) }
}
