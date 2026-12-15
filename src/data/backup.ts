import { defaultHome, isHomePreferences } from './home-preferences'
import {
  itemOf, APP_VERSION, MAIN_BOOK_ID, MAIN_BOOK_NAME, SCHEMA_VERSION, accountTypes, accountTypeLabels, billSources, billTypes, billTypeLabels,
  currencies, defaultGearCategories, gearStatuses, periods, statuses, tagsFromBills, upgradeAccount,
} from './model'
import type { Account, Bill, Budget, Category, GearCategory, GearItem, MonthlyReminder, Renewal, Snapshot, Subscription, Tag, Template, Transfer, WorkspaceBackup } from './model'
import { ICON_LIBRARY, isIconColor, isRecordIcon } from './icon-catalog'
import type { IconAppearance } from './icon-catalog'
import { defaultReminder, validReminderTime } from './reminders'
import { amountText, MAX_AMOUNT, validDate } from './format'

const object = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)
const nonempty = (value: unknown): value is string => typeof value === 'string' && !!value.trim()
const integer = (value: unknown, min: number, max: number) =>
  typeof value === 'number' && Number.isSafeInteger(value) && value >= min && value <= max
const member = (items: readonly unknown[], value: unknown) => items.includes(value)
const icon = isRecordIcon
const validAppearance = (value: Record<string, unknown>): value is Record<string, unknown> & IconAppearance =>
  (value.icon === undefined || isRecordIcon(value.icon))
  && (value.color === undefined || isIconColor(value.color))
  && (value.iconLibrary === undefined || value.iconLibrary === ICON_LIBRARY)
const amount = (value: unknown) => integer(value, 1, MAX_AMOUNT)
const optionalDate = (value: unknown) => value === '' || validDate(value)

function timestamp(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(value)) return false
  const date = new Date(value)
  return Number.isFinite(date.getTime()) && date.toISOString() === value
}

function isCategory(row: unknown): row is Category {
  return object(row) && nonempty(row.id) && nonempty(row.name) && validAppearance(row)
    && member(billTypes, row.type) && integer(row.order, 0, Number.MAX_SAFE_INTEGER)
    && (row.items === undefined || (row.type === 'expense' && Array.isArray(row.items)
      && row.items.every(item => object(item) && nonempty(item.id) && nonempty(item.name) && validAppearance(item))
      && new Set(row.items.map(item => item.id)).size === row.items.length
      && new Set(row.items.map(item => item.name.trim())).size === row.items.length))
    && (row.quickPinned === undefined || typeof row.quickPinned === 'boolean')
    && (row.quickHidden === undefined || typeof row.quickHidden === 'boolean')
    && !(row.quickPinned && row.quickHidden)
    && (row.quickOrder === undefined || integer(row.quickOrder, 0, Number.MAX_SAFE_INTEGER))
}

type LegacyAccount = Omit<Account, 'disabled' | 'icon'>

function isLegacyAccount(row: unknown): row is LegacyAccount {
  return object(row) && nonempty(row.id) && nonempty(row.name) && member(accountTypes, row.type)
    && integer(row.initialBalanceFen, -MAX_AMOUNT, MAX_AMOUNT)
}

function isAccount(row: unknown): row is Account {
  return object(row) && icon(row.icon) && validAppearance(row) && typeof row.disabled === 'boolean' && isLegacyAccount(row)
    && (row.creditLimitFen === undefined || (row.type === 'credit' && integer(row.creditLimitFen, 0, MAX_AMOUNT)))
}

function isTransfer(row: unknown): row is Transfer {
  return object(row) && nonempty(row.id) && nonempty(row.fromAccountId) && nonempty(row.toAccountId)
    && row.fromAccountId !== row.toAccountId && amount(row.amountFen) && validDate(row.date)
    && timestamp(row.createdAt) && typeof row.note === 'string'
}

function isBudget(row: unknown): row is Budget {
  return object(row) && nonempty(row.id) && typeof row.month === 'string' && validDate(row.month + '-01')
    && typeof row.categoryId === 'string' && amount(row.amountFen)
}

function isTag(row: unknown): row is Tag {
  return object(row) && nonempty(row.id) && nonempty(row.name)
}

function isTemplate(row: unknown): row is Template {
  return object(row) && nonempty(row.id) && nonempty(row.name) && member(billTypes, row.type)
    && nonempty(row.categoryId) && nonempty(row.accountId) && typeof row.note === 'string'
    && (row.amountFen === undefined || amount(row.amountFen))
    && validAppearance(row)
    && (row.fixedAmount === undefined || (typeof row.fixedAmount === 'boolean' && (!row.fixedAmount || row.amountFen !== undefined)))
    && (row.pinned === undefined || typeof row.pinned === 'boolean')
    && (row.order === undefined || integer(row.order, 0, Number.MAX_SAFE_INTEGER))
    && (row.tagIds === undefined || (Array.isArray(row.tagIds) && row.tagIds.every(nonempty)))
}

function isBill(row: unknown): row is Bill {
  return object(row) && nonempty(row.id) && amount(row.amountFen) && member(billTypes, row.type)
    && member(billSources, row.source) && nonempty(row.accountId) && nonempty(row.categoryId)
    && validDate(row.date) && timestamp(row.createdAt) && typeof row.note === 'string'
    && (row.imageData === undefined || (typeof row.imageData === 'string' && row.imageData.startsWith('data:image/')))
    && (row.templateId === undefined || (row.source === 'manual' && nonempty(row.templateId)))
    && (row.source === 'subscription' ? nonempty(row.subscriptionId) && row.type === 'expense' : row.subscriptionId === undefined)
    && (row.tagIds === undefined || (Array.isArray(row.tagIds) && row.tagIds.every(nonempty)))
    && (row.excludeBudget === undefined || typeof row.excludeBudget === 'boolean')
}

function validCover(row: Record<string, unknown>) {
  const crop = row.coverCrop
  if (crop === undefined) return true
  return !!row.imageData && object(crop)
    && typeof crop.x === 'number' && crop.x >= 0 && crop.x <= 1
    && typeof crop.y === 'number' && crop.y >= 0 && crop.y <= 1
    && typeof crop.zoom === 'number' && crop.zoom >= 1 && crop.zoom <= 4
}

function isGearItem(row: unknown): row is GearItem {
  return object(row) && validCover(row) && nonempty(row.id) && nonempty(row.name) && validAppearance(row)
    && nonempty(row.kind)
    && (row.parentId === undefined || nonempty(row.parentId))
    && (row.platform === undefined || typeof row.platform === 'string')
    && (row.kind === 'game' || row.platform === undefined)
    && member(gearStatuses, row.status)
    && integer(row.priceFen, 0, MAX_AMOUNT) && validDate(row.purchaseDate)
    && (row.status === 'using' ? row.endDate === undefined : validDate(row.endDate) && row.endDate >= row.purchaseDate)
    && (row.status === 'sold' ? integer(row.soldFen, 0, MAX_AMOUNT) : row.soldFen === undefined)
    && typeof row.note === 'string' && timestamp(row.createdAt)
    && (row.imageData === undefined || (typeof row.imageData === 'string' && row.imageData.startsWith('data:image/')))
    && (row.purchaseBillIds === undefined || Array.isArray(row.purchaseBillIds) && row.purchaseBillIds.every(nonempty)
      && (row.kind === 'vehicle' || row.purchaseBillIds.length <= 1))
    && (row.soldBillId === undefined || nonempty(row.soldBillId))
}

function isSubscription(row: unknown): row is Subscription {
  return object(row) && validCover(row) && nonempty(row.id) && nonempty(row.name) && icon(row.icon) && validAppearance(row) && amount(row.amountMinor)
    && member(currencies, row.currency) && member(periods, row.period) && member(statuses, row.status)
    && (row.startedAt === undefined || validDate(row.startedAt))
    && validDate(row.nextRenewalDate) && integer(row.renewalDay, 1, 31)
    && optionalDate(row.trialEndDate) && optionalDate(row.lastUsedDate)
    && nonempty(row.categoryId) && nonempty(row.accountId)
    && integer(row.reminderDays, 0, 365) && typeof row.note === 'string'
    && (row.totalPeriods === undefined || integer(row.totalPeriods, 1, 600))
    && (row.imageData === undefined || (typeof row.imageData === 'string' && row.imageData.startsWith('data:image/')))
}

function isRenewal(row: unknown): row is Renewal {
  return object(row) && nonempty(row.id) && nonempty(row.subscriptionId)
    && validDate(row.dueDate) && validDate(row.paidDate) && amount(row.amountFen)
}

function isMonthlyReminder(row: unknown): row is MonthlyReminder {
  return object(row) && nonempty(row.id) && nonempty(row.title) && integer(row.dayOfMonth, 1, 31)
    && member(billTypes, row.type) && nonempty(row.categoryId) && typeof row.enabled === 'boolean'
    && (row.accountId === undefined || nonempty(row.accountId)) && (row.amountFen === undefined || amount(row.amountFen))
    && (row.note === undefined || typeof row.note === 'string')
    && (row.handledMonth === undefined || (typeof row.handledMonth === 'string' && validDate(row.handledMonth + '-01')))
}

function readRows<T extends { id: string }>(
  value: unknown, guard: (row: unknown) => row is T, label: string,
): T[] {
  if (!Array.isArray(value) || !value.every(guard)) throw new Error(label + '数据格式有误')
  if (new Set(value.map(row => row.id)).size !== value.length) throw new Error(label + '中有重复记录')
  return value
}

export function createBackup(data: WorkspaceBackup) {
  return JSON.stringify({
    format: 'zenpa-backup', version: APP_VERSION, schemaVersion: SCHEMA_VERSION,
    exportedAt: new Date().toISOString(), data,
  }, null, 2)
}

export function readBackup(json: string): WorkspaceBackup {
  let file: unknown
  try { file = JSON.parse(json.replace(/^\uFEFF/, '')) } catch { throw new Error('请选择有效的钱波 JSON 备份文件') }
  if (!object(file) || file.format !== 'zenpa-backup') throw new Error('请选择钱波导出的 JSON 备份文件')
  if (!nonempty(file.version) || !timestamp(file.exportedAt)) throw new Error('备份文件缺少版本或导出时间')
  if (typeof file.schemaVersion !== 'number' || !Number.isInteger(file.schemaVersion) || file.schemaVersion < 1 || file.schemaVersion > SCHEMA_VERSION) throw new Error('此备份的数据结构版本与当前版本不兼容')
  if (!object(file.data)) throw new Error('备份文件缺少数据')

  const version = file.schemaVersion
  if (version < 5) {
    return { activeBookId: MAIN_BOOK_ID, books: [{ id: MAIN_BOOK_ID, name: MAIN_BOOK_NAME, data: readSnapshotData(file.data, version) }] }
  }

  if (!Array.isArray(file.data.books) || !nonempty(file.data.activeBookId)) throw new Error('备份中的账本列表无效')
  const activeBookId = file.data.activeBookId
  const books = file.data.books.map((book: unknown) => {
    if (!object(book) || !nonempty(book.id) || !nonempty(book.name) || !object(book.data)) throw new Error('备份中的账本格式无效')
    const { id, name } = book
    if (!validAppearance(book)) throw new Error('备份中的账本外观有误')
    return { id, name, icon: book.icon, iconLibrary: book.iconLibrary, color: book.color, data: readSnapshotData(book.data, version) }
  })
  if (!books.some(book => book.id === activeBookId) || new Set(books.map(book => book.id)).size !== books.length) {
    throw new Error('备份中的账本标识有冲突')
  }
  const tableNames = ['bills', 'categories', 'accounts', 'subscriptions', 'renewals', 'transfers', 'budgets', 'tags', 'templates', 'gear'] as const
  for (const table of tableNames) {
    const ids = books.flatMap(book => book.data[table].map(row => row.id))
    if (new Set(ids).size !== ids.length) throw new Error('备份中的账本间存在重复记录')
  }
  const defaultBookId = file.data.defaultBookId
  if (defaultBookId !== undefined && !books.some(book => book.id === defaultBookId)) throw new Error('备份中的默认账本无效')
  return { activeBookId, defaultBookId: typeof defaultBookId === 'string' ? defaultBookId : undefined, books }
}

function readSnapshotData(data: Record<string, unknown>, version: number): Snapshot {
  const bills = readRows(data.bills, isBill, '账单')
  const gear = version < 7 && data.gear === undefined ? [] : readRows(data.gear, isGearItem, '装备')
  const categories = readRows(data.categories, isCategory, '分类')
  const accounts = version === 1
    ? readRows(data.accounts, isLegacyAccount, '账户').map(upgradeAccount)
    : readRows(data.accounts, isAccount, '账户')
  const transfers = version === 1 ? [] : readRows(data.transfers, isTransfer, '转账')
  const subscriptions = readRows(data.subscriptions, isSubscription, '契约')
  const renewals = readRows(data.renewals, isRenewal, '续费记录')
  const budgets = version < 3 ? [] : readRows(data.budgets, isBudget, '预算')
  const tags = version < 4 ? tagsFromBills(bills) : readRows(data.tags, isTag, '标签')
  const templates = version < 4 ? [] : readRows(data.templates, isTemplate, '模板')
  const settings = data.settings
  const accountIds = new Set(accounts.map(row => row.id))
  const activeAccountIds = new Set(accounts.filter(row => !row.disabled).map(row => row.id))
  const byCategory = new Map(categories.map(row => [row.id, row]))
  const bySubscription = new Map(subscriptions.map(row => [row.id, row]))
  const byRenewal = new Map(renewals.map(row => [row.id, row]))
  const byBill = new Map(bills.map(row => [row.id, row]))
  if (!object(settings) || !nonempty(settings.defaultAccountId) || !accounts.some(row => row.id === settings.defaultAccountId && !row.disabled)) {
    throw new Error('备份中的默认账户无效')
  }
  if (settings.suggestionsEnabled !== undefined && typeof settings.suggestionsEnabled !== 'boolean') {
    throw new Error('备份中的记账推荐设置无效')
  }
  const quickAmounts = settings.quickAmountsFen ?? []
  if (!Array.isArray(quickAmounts) || !quickAmounts.every(amount)) throw new Error('备份中的快捷金额无效')
  let reminder = defaultReminder
  if (settings.reminder !== undefined) {
    const row = settings.reminder
    if (!object(row) || !validReminderTime(row.time) || (row.enabledSince !== null && !validDate(row.enabledSince))
      || (row.dailyDismissedOn !== undefined && !validDate(row.dailyDismissedOn))
      || (row.missedDismissedOn !== undefined && !validDate(row.missedDismissedOn))) {
      throw new Error('备份中的提醒设置无效')
    }
    const schedules = row.schedules === undefined ? undefined : readRows(row.schedules, isMonthlyReminder, '固定日程提醒')
    if (schedules?.some(schedule => byCategory.get(schedule.categoryId)?.type !== schedule.type
      || (schedule.accountId !== undefined && !accountIds.has(schedule.accountId)))) {
      throw new Error('备份中的固定日程关联了无效分类或账户')
    }
    reminder = { time: row.time, enabledSince: row.enabledSince,
      dailyDismissedOn: row.dailyDismissedOn, missedDismissedOn: row.missedDismissedOn, ...(schedules ? { schedules } : {}) }
  }
  if (!billTypes.every(type => categories.some(category => category.type === type))) {
    throw new Error('备份需要至少一个收入分类和一个支出分类')
  }

  for (const row of [...bills, ...templates, ...subscriptions]) {
    if (row.itemId !== undefined && !byCategory.get(row.categoryId)?.items?.some(item => item.id === row.itemId)) {
      throw new Error('账单、契约或模板关联了无效项目')
    }
  }
  const budgetKeys = new Set<string>()
  for (const budget of budgets) {
    const key = budget.month + '/' + budget.categoryId
    if (budgetKeys.has(key) || (budget.categoryId && byCategory.get(budget.categoryId)?.type !== 'expense')) {
      throw new Error('备份中的月度或分类预算有冲突')
    }
    budgetKeys.add(key)
  }
  for (const transfer of transfers) {
    if (!accountIds.has(transfer.fromAccountId) || !accountIds.has(transfer.toAccountId)) {
      throw new Error('备份中的转账关联了无效账户')
    }
  }
  const tagIds = new Set(tags.map(row => row.id))
  for (const template of templates) {
    if (template.tagIds?.some(id => !tagIds.has(id))) throw new Error('备份中的模板关联了无效标签')
    if (byCategory.get(template.categoryId)?.type !== template.type || !accountIds.has(template.accountId)) {
      throw new Error('备份中的模板关联了无效分类或账户')
    }
  }
  for (const bill of bills) {
    if (bill.tagIds?.some(id => !tagIds.has(id))) throw new Error('备份中的账单关联了无效标签')
    if (byCategory.get(bill.categoryId)?.type !== bill.type || !accountIds.has(bill.accountId)) {
      throw new Error('备份中的账单关联了无效分类或账户')
    }
    if (bill.subscriptionId && bySubscription.has(bill.subscriptionId)
      && byRenewal.get(bill.id)?.subscriptionId !== bill.subscriptionId) {
      throw new Error('备份中的契约账单缺少续费记录')
    }
  }
  for (const item of subscriptions) {
    if (byCategory.get(item.categoryId)?.type !== 'expense' || !(item.status === 'active' ? activeAccountIds : accountIds).has(item.accountId)) {
      throw new Error('备份中的契约关联了无效分类或账户')
    }
  }
  const cycles = new Map<string, Set<string>>()
  for (const renewal of renewals) {
    const item = bySubscription.get(renewal.subscriptionId)
    const bill = byBill.get(renewal.id)
    const dates = cycles.get(renewal.subscriptionId) ?? new Set<string>()
    if (!item || item.nextRenewalDate <= renewal.dueDate || dates.has(renewal.dueDate)
      || (bill && (bill.subscriptionId !== item.id || bill.date !== renewal.paidDate || bill.amountFen !== renewal.amountFen))) {
      throw new Error('备份中的续费记录存在冲突')
    }
    dates.add(renewal.dueDate)
    cycles.set(renewal.subscriptionId, dates)
  }
  const gearCategories = settings.gearCategories === undefined ? defaultGearCategories :
    readRows(settings.gearCategories, (row): row is GearCategory =>
      object(row) && nonempty(row.id) && nonempty(row.name) && validAppearance(row), '装备分类')
  const gearIds = new Map(gear.map(item => [item.id, item]))
  if (!gearCategories.length || gear.some(item => {
    if (!gearCategories.some(category => category.id === item.kind)) return true
    if (!item.parentId) return false
    const parent = gearIds.get(item.parentId)
    return !parent || parent.parentId || parent.kind !== 'computer' || item.kind !== 'hardware' || parent.endDate && (item.endDate ?? item.purchaseDate) > parent.endDate
  })) throw new Error('装备分类或配件归属有误')
  const home = settings.home ?? defaultHome
  if (!isHomePreferences(home)) throw new Error('备份中的首页设置无效')
  return { bills, gear, transfers, budgets, tags, templates, categories, accounts, subscriptions, renewals, settings: {
    defaultAccountId: settings.defaultAccountId, suggestionsEnabled: settings.suggestionsEnabled ?? true,
    quickAmountsFen: [...new Set<number>(quickAmounts)], reminder, home, gearCategories,
  } }
}

function csvCell(value: string, protect = true) {
  const safe = protect && /^[\s\uFEFF]*[=+\-@\t\r\n]/.test(value) ? "'" + value : value
  return '"' + safe.replaceAll('"', '""') + '"'
}

export function createCsv({ bills, accounts, categories }: Snapshot) {
  const categoryMap = new Map(categories.map(row => [row.id, row]))
  const accountNames = new Map(accounts.map(row => [row.id, row]))
  const sourceLabels = { manual: '手动', subscription: '契约', import: '导入', recognition: '自动识别' }
  const header = '日期,收支类型,金额（元）,分类,项目,账户,账户类型,备注,来源,创建时间'
  const rows = [...bills].sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt))
    .map(bill => {
      const account = accountNames.get(bill.accountId)
      const category = categoryMap.get(bill.categoryId)
      return [
        csvCell(bill.date), csvCell(billTypeLabels[bill.type]), csvCell(amountText(bill.amountFen), false),
        csvCell(category?.name ?? ''), csvCell(itemOf(category, bill.itemId)?.name ?? ''), csvCell(account?.name ?? ''),
        csvCell(account ? accountTypeLabels[account.type] : ''), csvCell(bill.note),
        csvCell(sourceLabels[bill.source]), csvCell(bill.createdAt),
      ].join(',')
    })
  return '\uFEFF' + [header, ...rows].join('\r\n')
}
