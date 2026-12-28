import { ICON_LIBRARY } from './icon-catalog'
import type { IconAppearance } from './icon-catalog'

export type CoverCrop = { x: number; y: number; zoom: number }

export const APP_VERSION = '1.0.0-rc.2'
export const SCHEMA_VERSION = 10

export const billTypes = ['expense', 'income'] as const
export type BillType = typeof billTypes[number]
export const billTypeLabels = { expense: '支出', income: '收入' }
export const billSources = ['manual', 'subscription', 'import', 'recognition'] as const
export const periods = [1, 3, 6, 12] as const
export type Period = typeof periods[number] | `${number}d`
export function validPeriod(value: unknown): value is Period {
  return periods.some(period => period === value) || typeof value === 'string' && /^[1-9]\d{0,3}d$/.test(value)
}
export function periodLabel(value: Period) {
  return typeof value === 'string' ? value.slice(0, -1) + '天' : ({ 1: '每月', 3: '每季', 6: '半年', 12: '每年' })[value]
}
export const statuses = ['active', 'paused', 'cancelled'] as const
export type SubscriptionStatus = typeof statuses[number]
export const statusLabels: Record<SubscriptionStatus, string> = {
  active: '使用中', paused: '暂停', cancelled: '已结束',
}
export const currencies = ['CNY', 'USD', 'HKD', 'EUR', 'JPY', 'GBP', 'TWD', 'SGD', 'CAD', 'AUD', 'KRW', 'TRY'] as const
export type Currency = typeof currencies[number]
export const currencyLabels: Record<Currency, string> = {
  CNY: '人民币', USD: '美元', HKD: '港币', EUR: '欧元', JPY: '日元', GBP: '英镑',
  TWD: '新台币', SGD: '新加坡元', CAD: '加拿大元', AUD: '澳元', KRW: '韩元', TRY: '土耳其里拉',
}

export interface Bill {
  id: string
  amountFen: number
  type: BillType
  itemId?: string
  categoryId: string
  date: string
  note: string
  createdAt: string
  source: typeof billSources[number]
  subscriptionId?: string
  templateId?: string
  imageId?: string
  excludeBudget?: boolean
}
export type BillInput = Pick<Bill, 'amountFen' | 'type' | 'itemId' | 'categoryId' | 'date' | 'note' | 'imageId' | 'excludeBudget'>

export interface GearCategory extends IconAppearance {
  id: string
  name: string
}

export const defaultGearCategories: GearCategory[] = [
  { id: 'device', name: '数码设备', icon: 'phone' },
  { id: 'computer', name: '组装电脑', icon: 'desktop' },
  { id: 'hardware', name: '电脑硬件', icon: 'cpu' },
  { id: 'accessory', name: '外设配件', icon: 'headphones', color: 'rose' },
  { id: 'console', name: '游戏设备', icon: 'console' },
  { id: 'game', name: '游戏收藏', icon: 'cartridge', color: 'amber' },
  { id: 'home', name: '家电家居', icon: 'home' },
  { id: 'vehicle', name: '车辆', icon: 'car' },
  { id: 'other', name: '其他', icon: 'sparkles', color: 'jade' },
]
export const gearStatuses = ['using', 'retired', 'sold'] as const
export type GearStatus = typeof gearStatuses[number]

export interface GearItem extends IconAppearance {
  id: string
  name: string
  kind: string
  parentId?: string
  platform?: string
  priceFen: number
  purchaseDate: string
  status: GearStatus
  soldFen?: number
  endDate?: string
  note: string
  imageId?: string
  coverCrop?: CoverCrop
  purchaseBillIds?: string[]
  soldBillId?: string
  createdAt: string
}
export type GearInput = Omit<GearItem, 'id' | 'createdAt' | 'purchaseBillIds' | 'soldBillId'>

export interface CategoryItem {
  disabled?: boolean
  id: string
  name: string
  icon?: string
}

export function itemOf(category: Category | undefined, itemId?: string) {
  return itemId ? category?.items?.find(row => row.id === itemId) : undefined
}

export interface Category extends IconAppearance {
  disabled?: boolean
  items?: CategoryItem[]
  id: string
  name: string
  type: BillType
  order: number
}

export interface Template extends IconAppearance {
  id: string
  name: string
  type: BillType
  itemId?: string
  categoryId: string
  note: string
  amountFen?: number
  fixedAmount?: boolean
  icon?: string
  pinned?: boolean
  order?: number
}

export type TemplateInput = Omit<Template, 'id' | 'pinned' | 'order'>

export interface Budget {
  id: string
  month: string
  categoryId: string
  amountFen: number
  // 单月调整保留原月额度，null 表示下月继续按更早的设置计算。
  recurringFen?: number | null
}

export interface Subscription extends IconAppearance {
  id: string
  name: string
  icon: string
  imageId?: string
  coverCrop?: CoverCrop
  amountMinor: number
  currency: Currency
  period: Period
  stoppedAt?: string
  startedAt?: string
  nextRenewalDate: string
  renewalDay: number
  trialEndDate: string
  categoryId: string
  reminderDays: number
  itemId?: string
  totalPeriods?: number
  endDate?: string
  note: string
  status: SubscriptionStatus
  lastUsedDate: string
}
export type SubscriptionInput = Omit<Subscription, 'id' | 'renewalDay'> & { renewalDay?: number }

// A confirmed cycle stays recorded even if its bill is deleted.
export interface Renewal {
  originalSource?: Exclude<Bill['source'], 'subscription'>
  id: string
  subscriptionId: string
  dueDate: string
  paidDate: string
  amountFen: number
}

export interface MonthlyReminder {
  id: string
  title: string
  dayOfMonth: number
  time?: string
  type: BillType
  categoryId: string
  amountFen?: number
  note?: string
  enabled: boolean
  startMonth?: string
  handledMonth?: string
}

export interface ReminderSettings {
  time: string
  enabledSince: string | null
  dailyDismissedOn?: string
  missedDismissedOn?: string
  schedules?: MonthlyReminder[]
}

export interface BookSettings {
  gearCategories: GearCategory[]
  suggestionsEnabled: boolean
  quickAmountsFen: number[]
  reminder: ReminderSettings
  recentSearches?: string[]
}

export interface DayStat {
  date: string
  count: number
  incomeFen: number
  expenseFen: number
}

export interface Snapshot {
  bills: Bill[]
  gear: GearItem[]
  budgets: Budget[]
  templates: Template[]
  categories: Category[]
  subscriptions: Subscription[]
  renewals: Renewal[]
  settings: BookSettings
}

export type BookData = Omit<Snapshot, 'bills'> & {
  dayStats: DayStat[]
  billCount: number
}

function expense(id: string, name: string, icon: string, items: [string, string?, string?][] = []) {
  return { id, name, icon, items: items.map(([label, symbol, key], index) => ({
    id: key ?? id + '-' + index, name: label, icon: symbol,
  })) }
}

export const defaultCategories: Category[] = [
  expense('food', '餐饮', 'utensils', [
    ['早餐', 'breakfast'], ['午餐', 'utensils'], ['晚餐', 'hotpot'], ['夜宵', 'skewer'], ['饮品', 'drink'], ['零食', 'snack'],
  ]),
  expense('travel', '交通', 'bus', [
    ['公交', 'bus'], ['地铁', 'train'], ['打车', 'rideshare'], ['骑行', 'bicycle'],
  ]),
  expense('shopping', '购物', 'bag'),
  expense('household', '生活服务', 'haircut'),
  expense('game', '游戏', 'game', [
    ['数字游戏', 'digital-game', 'game-digital'], ['实体游戏', 'cartridge', 'game-physical'], ['游戏充值', 'game-topup', 'game-topup'],
  ]),
  expense('digital', '数码', 'laptop', [
    ['手机', 'phone'], ['电脑', 'desktop'], ['游戏机', 'console', 'digital-console'], ['配件', 'headphones', 'digital-accessory'],
  ]),
  expense('leisure', '娱乐', 'film'),
  expense('services', '订阅', 'repeat', [
    ['影音', 'music', 'services-media'], ['软件', 'cloud', 'services-software'], ['AI', 'ai', 'services-ai'],
  ]),
  expense('home', '居住', 'home', [
    ['房租', 'home', 'home-rent'], ['水电', 'zap'], ['物业', 'receipt'], ['宽带', 'broadband'],
  ]),
  expense('clothes', '服饰', 'shirt'),
  expense('medicine', '医疗', 'pill'),
  expense('education', '学习', 'book'),
  expense('car', '养车', 'car', [
    ['停车', 'parking'], ['高速', 'highway'], ['保险', 'insurance'], ['保养', 'repair'], ['洗车', 'wash'],
  ]),
  expense('trip', '旅行', 'suitcase'),
  expense('social', '人情', 'gift'),
  expense('fog', '迷雾', 'fog'),
  expense('expense-other', '其他', 'more'),
].map((row, order): Category => ({ ...row, iconLibrary: ICON_LIBRARY, order, type: 'expense' }))

defaultCategories.push(...[
  ['salary', '工资', 'salary'], ['bonus', '奖金', 'bonus'], ['side-job', '副业', 'freelance'], ['investment', '理财', 'investment'],
  ['red-packet', '礼金', 'envelope'], ['reimbursement', '报销', 'reimbursement'], ['resale', '二手出售', 'resale'], ['income-other', '其他', 'more'],
].map(([id, name, icon], order): Category => ({ id, name, icon, iconLibrary: ICON_LIBRARY, order, type: 'income' })))
