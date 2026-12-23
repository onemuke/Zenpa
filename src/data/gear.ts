import { daysBetween } from './format'
import { isRecordIcon, categoryIconFallback, resolveIcon } from './icon-catalog'
import { itemOf, type Bill, type Category, type GearItem, type GearStatus } from './model'

export function gearBillIcon(category: Category | undefined, itemId?: string) {
  const icon = itemOf(category, itemId)?.icon
  return isRecordIcon(icon) ? icon : resolveIcon(category, categoryIconFallback(category?.type)).id
}

export const gearStatusLabels: Record<GearStatus, string> = { using: '持有中', retired: '已淘汰', sold: '已出售' }

export const specialGearKinds = new Set(['computer', 'hardware', 'game', 'vehicle'])

const purchases = [
  ['device', 'digital'], ['game', 'game'], ['game', 'gaming'], ['vehicle', 'car'],
  ['home', 'home'], ['other', 'shopping'],
]

export function gearKindForCategory(category: Category | undefined) {
  if (category?.type !== 'expense') return
  return purchases.find(([, id]) => category.id === id)?.[0]
}

export function gearKindForBill(category: Category | undefined, itemId?: string) {
  const kind = gearKindForCategory(category)
  // 旧账本的实体游戏是独立分类，电脑配件使用 digital-2。
  if (category?.id === 'game' && itemId !== 'game-physical') return
  if (kind === 'device') {
    if (itemId === 'digital-2') return 'hardware'
    if (itemId === 'digital-console') return 'console'
    if (itemId === 'digital-accessory') return 'accessory'
  }
  if (kind === 'vehicle' && itemId !== 'vehicle-purchase' && (itemId || itemOf(category, 'vehicle-purchase'))) return
  return kind
}

export function gearBillCategory(categories: Category[], kind: string, type: 'expense' | 'income') {
  const find = (id: string) => categories.find(row => !row.disabled && row.type === type && row.id === id)
  if (type === 'income') return find('resale') ?? find('income-other')
  const target = ['computer', 'hardware', 'accessory', 'console'].includes(kind) ? 'device' : kind
  for (const [key, id] of purchases) {
    if (key !== target) continue
    const category = find(id)
    if (category) return category
  }
  return find('expense-other')
}

export function gearPurchaseItem(category: Category, kind: string) {
  const id = kind === 'vehicle' ? 'vehicle-purchase' : kind === 'game' ? 'game-physical'
    : kind === 'console' ? 'digital-console' : kind === 'accessory' ? 'digital-accessory' : undefined
  const item = itemOf(category, id)
  return item?.disabled ? undefined : item?.id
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

export function vehicleCategory(categories: readonly Category[]) {
  return categories.find(row => gearKindForCategory(row) === 'vehicle')
}

export function vehicleCosts(data: { gear: readonly GearItem[]; categories: readonly Category[]; bills?: readonly Bill[] }, today: string, carBills?: readonly Bill[]) {
  const costs = new Map<string, VehicleCosts>()
  const vehicles = data.gear.filter(row => row.kind === 'vehicle')
  const car = vehicleCategory(data.categories)
  if (!vehicles.length || !car) return costs
  const items = new Map(car.items?.map(row => [row.id, row]))
  for (const bill of carBills ?? data.bills ?? []) {
    if (bill.categoryId !== car.id || bill.type !== 'expense' || bill.date > today) continue
    const project = items.get(bill.itemId ?? '')
    // 成交总价已包含首付及贷款本金，只累计明确的用车项目。
    if (!project || bill.itemId === 'vehicle-purchase' || bill.itemId === 'vehicle-loan') continue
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
