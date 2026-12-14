import { ICON_LIBRARY } from './icon-catalog'
import type { HomePreferences } from './home-preferences'
import type { IconAppearance } from './icon-catalog'

export const APP_VERSION = '0.3.0'
export const SCHEMA_VERSION = 8

export const billTypes = ['expense', 'income'] as const
export type BillType = typeof billTypes[number]
export const billTypeLabels = { expense: '支出', income: '收入' }
export const billSources = ['manual', 'subscription', 'import', 'recognition'] as const
export const accountTypes = ['cash', 'bank', 'wechat', 'alipay', 'credit', 'wallet', 'other'] as const
export type AccountType = typeof accountTypes[number]
export const accountTypeLabels: Record<AccountType, string> = {
  cash: '现金', bank: '银行卡', wechat: '微信钱包', alipay: '支付宝', wallet: '电子钱包', credit: '信用卡', other: '自定义',
}
export const periods = ['30d', 1, 3, 6, 12] as const
export type Period = typeof periods[number]
export const periodLabels: Record<Period, string> = { '30d': '30天', 1: '月付', 3: '季付', 6: '半年', 12: '年付' }
export const statuses = ['active', 'paused', 'cancelled'] as const
export type SubscriptionStatus = typeof statuses[number]
export const statusLabels: Record<SubscriptionStatus, string> = {
  active: '使用中', paused: '暂停', cancelled: '已取消',
}
export const currencies = ['CNY', 'USD', 'HKD', 'EUR', 'JPY', 'GBP', 'TWD', 'SGD', 'CAD', 'AUD', 'KRW', 'TRY'] as const
export type Currency = typeof currencies[number]

export interface Bill {
  id: string
  amountFen: number
  type: BillType
  categoryId: string
  accountId: string
  date: string
  note: string
  createdAt: string
  source: typeof billSources[number]
  subscriptionId?: string
  templateId?: string
  tagIds?: string[]
  imageData?: string
  excludeBudget?: boolean
}
export type BillInput = Pick<Bill, 'amountFen' | 'type' | 'categoryId' | 'accountId' | 'date' | 'note' | 'tagIds' | 'imageData' | 'excludeBudget'>

export interface GearCategory extends IconAppearance {
  id: string
  name: string
}

export const defaultGearCategories: GearCategory[] = [
  { id: 'device', name: '数码设备', icon: 'phone' },
  { id: 'hardware', name: '电脑硬件', icon: 'laptop' },
  { id: 'accessory', name: '外设配件', icon: 'music', color: 'rose' },
  { id: 'console', name: '游戏设备', icon: 'game' },
  { id: 'game', name: '游戏收藏', icon: 'game', color: 'amber' },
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
  edition?: 'physical' | 'digital'
  priceFen: number
  purchaseDate: string
  status: GearStatus
  soldFen?: number
  endDate?: string
  note: string
  imageData?: string
  billId?: string
  soldBillId?: string
  createdAt: string
}
export type GearInput = Omit<GearItem, 'id' | 'createdAt' | 'billId' | 'soldBillId'>

export interface Category extends IconAppearance {
  id: string
  name: string
  type: BillType
  order: number
  quickPinned?: boolean
  quickHidden?: boolean
  quickOrder?: number
}

export interface Account extends IconAppearance {
  id: string
  name: string
  type: AccountType
  initialBalanceFen: number
  icon: string
  disabled: boolean
  creditLimitFen?: number
}

export interface Transfer {
  id: string
  fromAccountId: string
  toAccountId: string
  amountFen: number
  date: string
  note: string
  createdAt: string
}
export type TransferInput = Omit<Transfer, 'id' | 'createdAt'>

export interface Tag {
  id: string
  name: string
}

export interface Template extends IconAppearance {
  id: string
  name: string
  type: BillType
  categoryId: string
  accountId: string
  note: string
  amountFen?: number
  fixedAmount?: boolean
  icon?: string
  tagIds?: string[]
  pinned?: boolean
  order?: number
}

export type TemplateInput = Omit<Template, 'id' | 'pinned' | 'order'>

export function tagsFromBills(bills: Bill[]): Tag[] {
  return [...new Set(bills.flatMap(row => row.tagIds ?? []))].map(id => ({ id, name: id }))
}

export interface Budget {
  id: string
  month: string
  categoryId: string
  amountFen: number
}

export interface Subscription extends IconAppearance {
  id: string
  name: string
  icon: string
  imageData?: string
  amountMinor: number
  currency: Currency
  period: Period
  startedAt?: string
  nextRenewalDate: string
  renewalDay: number
  trialEndDate: string
  categoryId: string
  accountId: string
  reminderDays: number
  totalPeriods?: number
  note: string
  status: SubscriptionStatus
  lastUsedDate: string
}
export type SubscriptionInput = Omit<Subscription, 'id' | 'renewalDay'>

// A confirmed cycle stays recorded even if its bill is deleted.
export interface Renewal {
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
  type: BillType
  categoryId: string
  accountId?: string
  amountFen?: number
  note?: string
  enabled: boolean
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
  defaultAccountId: string
  suggestionsEnabled: boolean
  quickAmountsFen: number[]
  reminder: ReminderSettings
  home: HomePreferences
}

export interface Snapshot {
  bills: Bill[]
  gear: GearItem[]
  transfers: Transfer[]
  budgets: Budget[]
  tags: Tag[]
  templates: Template[]
  categories: Category[]
  accounts: Account[]
  subscriptions: Subscription[]
  renewals: Renewal[]
  settings: BookSettings
}

export const defaultCategories: Category[] = [
  ['food', '餐饮', 'utensils'], ['travel', '交通', 'bus'], ['digital', '数码', 'laptop'],
  ['gaming', '游戏', 'game'], ['snacks', '零食', 'coffee'], ['shopping', '购物', 'bag'],
  ['household', '日用', 'basket'], ['leisure', '娱乐', 'music'], ['home', '居住', 'home'],
  ['medicine', '医疗', 'heart'], ['education', '学习', 'book'], ['services', '订阅服务', 'repeat'],
  ['expense-other', '其他支出', 'more'],
].map(([id, name, icon], order) => ({ id, name, icon, iconLibrary: ICON_LIBRARY, order, type: 'expense' }))
defaultCategories.push(...[
  ['salary', '工资', 'briefcase'], ['bonus', '奖金', 'gift'], ['side-job', '兼职', 'laptop'],
  ['refund', '退款', 'return'], ['resale', '二手出售', 'bag'], ['income-other', '其他收入', 'more'],
].map(([id, name, icon], order): Category => ({ id, name, icon, iconLibrary: ICON_LIBRARY, order, type: 'income' })))

export const defaultAccounts: Account[] = [
  { id: 'wechat', name: '微信', type: 'wechat', initialBalanceFen: 0, icon: 'phone', disabled: false },
  { id: 'alipay', name: '支付宝', type: 'alipay', initialBalanceFen: 0, icon: 'phone', disabled: false },
  { id: 'bank', name: '银行卡', type: 'bank', initialBalanceFen: 0, icon: 'bank', disabled: false },
  { id: 'cash', name: '现金', type: 'cash', initialBalanceFen: 0, icon: 'cash', disabled: false },
]

export const accountIcons: Record<AccountType, string> = {
  cash: 'cash', bank: 'bank', wechat: 'phone', alipay: 'phone',
  credit: 'credit', wallet: 'wallet', other: 'wallet',
}

export function upgradeAccount(account: Omit<Account, 'icon' | 'disabled'>): Account {
  const type = account.type === 'wallet' && (account.id === 'wechat' || account.id === 'alipay')
    ? account.id : account.type
  return { ...account, type, icon: accountIcons[type], disabled: false }
}

export const MAIN_BOOK_ID = 'personal'
export const MAIN_BOOK_NAME = '日常生活'

export interface Book extends IconAppearance {
  id: string
  name: string
}

export interface Workspace {
  activeBookId: string
  defaultBookId?: string
  recentSearches: string[]
  books: Book[]
}

export interface WorkspaceBackup {
  activeBookId: string
  defaultBookId?: string
  books: (Book & { data: Snapshot })[]
}
