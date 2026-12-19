import { ICON_LIBRARY } from './icon-catalog'
import type { HomePreferences } from './home-preferences'
import type { IconAppearance } from './icon-catalog'

export type CoverCrop = { x: number; y: number; zoom: number }

export const APP_VERSION = '1.0.0-rc.1'
export const SCHEMA_VERSION = 9

export const billTypes = ['expense', 'income'] as const
export type BillType = typeof billTypes[number]
export const billTypeLabels = { expense: '支出', income: '收入' }
export const billSources = ['manual', 'subscription', 'import', 'recognition'] as const
export const accountTypes = ['cash', 'bank', 'wechat', 'alipay', 'credit', 'wallet', 'other'] as const
export type AccountType = typeof accountTypes[number]
export const accountTypeLabels: Record<AccountType, string> = {
  cash: '现金', bank: '银行卡', wechat: '微信钱包', alipay: '支付宝', wallet: '电子钱包', credit: '信用卡', other: '自定义',
}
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
  accountId: string
  date: string
  note: string
  createdAt: string
  source: typeof billSources[number]
  subscriptionId?: string
  templateId?: string
  tagIds?: string[]
  imageId?: string
  excludeBudget?: boolean
}
export type BillInput = Pick<Bill, 'amountFen' | 'type' | 'itemId' | 'categoryId' | 'accountId' | 'date' | 'note' | 'tagIds' | 'imageId' | 'excludeBudget'>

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
  itemId?: string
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
  accountId: string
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
  accountId?: string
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

function expense(id: string, name: string, icon: string, items: [string, string?, string?][] = []) {
  return { id, name, icon, items: items.map(([label, symbol, key], index) => ({
    id: key ?? id + '-' + index, name: label, icon: symbol,
  })) }
}

export const defaultCategories: Category[] = [
  expense('food', '餐饮', 'utensils', [
    ['面条', 'noodles'], ['馄饨', 'dumpling'], ['路边摊', 'skewer'], ['外卖', 'takeout'], ['饮料', 'drink'], ['聚餐'],
  ]),
  expense('car', '养车', 'car', [
    ['高速费', 'highway'], ['停车费', 'parking'], ['充电费', 'charger'], ['保险', 'insurance'],
    ['保养', 'repair'], ['洗车', 'wash'], ['购车', undefined, 'vehicle-purchase'], ['车贷', undefined, 'vehicle-loan'],
  ]),
  expense('digital-game', '数字游戏', 'game', [['游戏购买'], ['充值'], ['月卡'], ['通行证'], ['游戏会员']]),
  expense('household', '日用', 'basket', [['理发', 'haircut'], ['话费', 'phone']]),
  expense('digital', '数码', 'laptop', [['手机', 'phone'], ['电脑', 'desktop'], ['电脑配件', 'cpu'], ['游戏机', 'console'], ['外设', 'mouse'], ['数码配件']]),
  expense('ai', 'AI', 'ai', [['会员'], ['API 充值']]),
  expense('gaming', '实体游戏', 'cartridge', [['卡带', 'cartridge'], ['光盘']]),
  expense('travel', '交通', 'bus', [['打车', 'car'], ['高铁', 'train'], ['公交', 'bus'], ['地铁']]),
  expense('shopping', '杂物', 'box'),
  expense('clothes', '服饰', 'shirt'),
  expense('services', '订阅服务', 'repeat', [['音乐会员'], ['视频会员'], ['购物会员'], ['网络服务']]),
  expense('education', '学习', 'book'),
  expense('home', '居住', 'home', [['水电'], ['热水'], ['家具'], ['家电'], ['房租']]),
  expense('leisure', '娱乐', 'film'),
  expense('social', '人情', 'gift'),
  expense('medicine', '医疗', 'pill'),
  expense('trip', '旅行', 'suitcase'),
  expense('charity', '公益', 'charity'),
  expense('fog', '迷雾', 'fog'),
  expense('expense-other', '其他', 'more'),
].map((row, order): Category => ({ ...row, iconLibrary: ICON_LIBRARY, order, type: 'expense' }))

defaultCategories.push(...[
  ['salary', '工资', 'briefcase'], ['side-job', '副业', 'rocket'], ['rideshare', '顺风车', 'rideshare'],
  ['resale', '二手出售', 'resale'], ['bonus', '奖金', 'cash'], ['red-packet', '礼金', 'envelope'],
  ['reimbursement', '报销', 'receipt'], ['refund', '退款', 'return'], ['income-other', '其他', 'more'],
].map(([id, name, icon], order): Category => ({ id, name, icon, iconLibrary: ICON_LIBRARY, order, type: 'income' })))

export const defaultAccounts: Account[] = [
  { id: 'wechat', name: '微信', type: 'wechat', initialBalanceFen: 0, icon: 'brand-wechatpay', disabled: false },
  { id: 'alipay', name: '支付宝', type: 'alipay', initialBalanceFen: 0, icon: 'brand-alipay', disabled: false },
  { id: 'bank', name: '银行卡', type: 'bank', initialBalanceFen: 0, icon: 'bank', disabled: false },
  { id: 'cash', name: '现金', type: 'cash', initialBalanceFen: 0, icon: 'cash', disabled: false },
]

export const accountIcons: Record<AccountType, string> = {
  cash: 'cash', bank: 'bank', wechat: 'brand-wechatpay', alipay: 'brand-alipay',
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
