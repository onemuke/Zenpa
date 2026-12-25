import { budgetsForMonth } from './budgets'
import { referencedImages } from './image'
import Dexie, { liveQuery } from 'dexie'
import type { ObservabilitySet, Table } from 'dexie'
import { ICON_LIBRARY, categoryIconFallback, iconCatalog, iconKeys, isBrandIcon, isIconColor, isRecordIcon } from './icon-catalog'
import type { IconAppearance } from './icon-catalog'
import { billFingerprint } from './bill-undo'
import type { BillUndoInfo, BillUndoRecord } from './bill-undo'
import { csvCategoryKey, duplicateBillKey } from './csv'
import type { BillImport } from './csv'
import { gearBillCategory, gearKindForBill, gearPurchaseItem, specialGearKinds } from './gear'
import { addAmount, emptyAmountSummary, type AmountSummary, entryAmountLimit, maxEntryAmountFen, orderTemplates, templateLimit, type CategoryNoteSummary, type EntryLink, type TemplateUsage } from './quick-entry'
import { remainingPeriods, subscriptionAppearance } from './subscriptions'
import { defaultReminder, dueReminderDate, pendingMonth, validReminderTime } from './reminders'
import type {
  Bill, BillInput, BillType, BookData, BookSettings, Budget, Category, DayStat, GearCategory, GearInput, GearItem,
  MonthlyReminder, ReminderSettings, Renewal, Snapshot, Subscription, SubscriptionInput, Template, TemplateInput,
} from './model'
import { defaultCategories, defaultGearCategories, gearStatuses, validPeriod } from './model'
import { searchKey } from './global-search'
import { daysBetween, localDate, MAX_AMOUNT, nextRenewal, shiftMonth, validDate } from './format'

interface SettingsRow {
  id: 'app'
  suggestionsEnabled?: boolean
  quickAmountsFen?: number[]
  reminder?: ReminderSettings
  gearCategories?: GearCategory[]
  recentSearches?: string[]
}

const ledgerTables = ['bills', 'categories', 'subscriptions', 'renewals', 'budgets', 'templates', 'gear'] as const

class ZenpaDatabase extends Dexie {
  declare noteStats: Table<Map<string, CategoryNoteSummary>, string>
  declare amountStats: Table<AmountSummary, string>
  declare images: Table<Blob, string>
  declare templates: Table<Template, string>
  declare budgets: Table<Budget, string>
  declare bills: Table<Bill, string>
  declare dailyStats: Table<DayStat, string>
  declare gear: Table<GearItem, string>
  declare categories: Table<Category, string>
  declare subscriptions: Table<Subscription, string>
  declare renewals: Table<Renewal, string>
  declare undo: Table<BillUndoRecord, 'latest'>
  declare settings: Table<SettingsRow, 'app'>

  constructor() {
    super('zenpa', { cache: 'immutable' })
    this.version(11).stores({
      images: '',
      bills: 'id, date, categoryId, [categoryId+date], templateId, imageId',
      categories: 'id',
      subscriptions: 'id, categoryId, imageId',
      renewals: 'id, &[subscriptionId+dueDate], subscriptionId',
      budgets: 'id, &[month+categoryId], categoryId',
      templates: 'id, categoryId',
      gear: 'id, kind, status, imageId',
      dailyStats: 'date',
      undo: 'key',
      settings: 'id',
    })
    this.version(12).stores({
      bills: 'id, date, categoryId, [categoryId+date], imageId, [amountFen+date], [templateId+createdAt]',
      noteStats: '',
      amountStats: '',
    })
    this.version(13).stores({
      subscriptions: 'id, categoryId, imageId, status',
      gear: 'id, kind, status, imageId, *purchaseBillIds, soldBillId',
    })
    this.on('populate', transaction => {
      void transaction.table('categories').bulkAdd(defaultCategories)
      void transaction.table('settings').add({ id: 'app' })
    })
  }
}

const db = new ZenpaDatabase()
const drafts = new Set<Map<string, Blob>>()

function draftImage(id: string) {
  for (const editor of drafts) if (editor.has(id)) return editor.get(id)
}

export const imageRepository = {
  registerDrafts(editor: Map<string, Blob>) {
    drafts.add(editor)
    return () => { drafts.delete(editor) }
  },
  async get(id: string) { return draftImage(id) ?? db.images.get(id) },
  async stats() {
    let bytes = 0
    let count = 0
    await db.images.each(blob => { bytes += blob.size; count++ })
    return { bytes, count }
  },
}

async function storeImage(id?: string) {
  if (!id || await db.images.where(':id').equals(id).count()) return
  const blob = draftImage(id)
  if (!blob) throw new Error('图片已失效，请重新选择')
  await db.images.add(blob, id)
}

function undoImages(change?: BillUndoRecord) {
  if (!change) return []
  const linked = change.link && 'item' in change.link ? [change.link.item] : []
  return [...change.before, ...change.after, ...linked].flatMap(row => row.imageId ? [row.imageId] : [])
}

async function removeUnused(candidates: string[]) {
  if (!candidates.length) return
  const ids = new Set(candidates)
  const latestUndo = await db.undo.get('latest')
  for (const id of undoImages(latestUndo)) ids.delete(id)
  for (const table of [db.bills, db.gear, db.subscriptions]) {
    if (!ids.size) return
    const used = await table.where('imageId').anyOf([...ids]).uniqueKeys()
    for (const id of used) ids.delete(String(id))
  }
  if (ids.size) await db.images.bulkDelete([...ids])
}

const entryStores = [db.noteStats, db.amountStats]
const imageStores = [...entryStores, db.images, db.bills, db.dailyStats, db.gear, db.subscriptions, db.undo]
const tables = [...ledgerTables.map(name => db[name]), db.settings]

function addNote(rows: Map<string, CategoryNoteSummary>, bill: Bill) {
  const text = bill.note.trim()
  if (!text) return
  const key = (bill.itemId ?? '') + '\0' + text
  const latest = bill.source === 'import' ? bill.date : bill.createdAt
  const row = rows.get(key)
  if (!row) rows.set(key, { itemId: bill.itemId, text, key: searchKey(text), count: 1, latest })
  else {
    row.count++
    // 编辑时排除当前账单后，仍可按上一次使用时间排序。
    if (latest >= row.latest) { row.previous = row.latest; row.latest = latest }
    else if (!row.previous || latest > row.previous) row.previous = latest
  }
}

// 推荐汇总与流水在同一事务内更新。新增只累加，修改或撤销后按需重建受影响的分类。
async function invalidateEntryStats(categories: Iterable<string>) {
  const ids = [...new Set(categories)]
  if (ids.length) await Promise.all(entryStores.map(table => table.bulkDelete(ids)))
}

async function appendEntryStats(bill: Bill) {
  const category = bill.categoryId
  await Promise.all([
    bill.note.trim() && db.noteStats.get(category).then(rows => {
      if (!rows) return
      addNote(rows, bill)
      return db.noteStats.put(rows, category)
    }),
    !bill.subscriptionId && db.amountStats.get(category).then(summary => {
      if (!summary || bill.date < summary.start || bill.date > summary.today) return
      addAmount(summary, bill)
      return db.amountStats.put(summary, category)
    }),
  ])
}

// 恢复与导入已经拿到了流水，直接生成汇总，不再从数据库读取一遍。
async function buildEntryStats(bills: readonly Bill[]) {
  const today = localDate()
  const groups = new Map<string, { notes: Map<string, CategoryNoteSummary>; amounts: AmountSummary }>()
  for (const bill of bills) {
    let group = groups.get(bill.categoryId)
    if (!group) {
      group = { notes: new Map(), amounts: emptyAmountSummary(today) }
      groups.set(bill.categoryId, group)
    }
    addNote(group.notes, bill)
    addAmount(group.amounts, bill)
  }
  const ids = [...groups.keys()]
  if (!ids.length) return
  await Promise.all([
    db.noteStats.bulkPut([...groups.values()].map(group => group.notes), ids),
    db.amountStats.bulkPut([...groups.values()].map(group => group.amounts), ids),
  ])
}

function buildDayStats(bills: readonly Bill[]): DayStat[] {
  const stats = new Map<string, DayStat>()
  for (const bill of bills) {
    const row = stats.get(bill.date)
    if (row) {
      row.count++
      if (bill.type === 'income') row.incomeFen += bill.amountFen
      else row.expenseFen += bill.amountFen
    } else {
      stats.set(bill.date, {
        date: bill.date, count: 1,
        incomeFen: bill.type === 'income' ? bill.amountFen : 0,
        expenseFen: bill.type === 'expense' ? bill.amountFen : 0,
      })
    }
  }
  return [...stats.values()]
}

async function applyDayStats(before: readonly Bill[], after: readonly Bill[]) {
  const deltas = new Map<string, { count: number; incomeFen: number; expenseFen: number }>()
  const accumulate = (bill: Bill, sign: 1 | -1) => {
    const entry = deltas.get(bill.date) ?? { count: 0, incomeFen: 0, expenseFen: 0 }
    entry.count += sign
    if (bill.type === 'income') entry.incomeFen += sign * bill.amountFen
    else entry.expenseFen += sign * bill.amountFen
    deltas.set(bill.date, entry)
  }
  for (const bill of before) accumulate(bill, -1)
  for (const bill of after) accumulate(bill, 1)
  const dates: string[] = []
  for (const [date, delta] of deltas) {
    if (delta.count || delta.incomeFen || delta.expenseFen) dates.push(date)
  }
  if (!dates.length) return
  const existing = await db.dailyStats.bulkGet(dates)
  const puts: DayStat[] = []
  const deletes: string[] = []
  dates.forEach((date, i) => {
    const prev = existing[i]
    const delta = deltas.get(date)!
    const count = (prev?.count ?? 0) + delta.count
    const incomeFen = (prev?.incomeFen ?? 0) + delta.incomeFen
    const expenseFen = (prev?.expenseFen ?? 0) + delta.expenseFen
    if (count > 0) puts.push({ date, count, incomeFen, expenseFen })
    else if (prev) deletes.push(date)
  })
  if (puts.length) await db.dailyStats.bulkPut(puts)
  if (deletes.length) await db.dailyStats.bulkDelete(deletes)
}

const id = () => {
  const bytes = crypto.getRandomValues(new Uint8Array(16))
  return Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('')
}

function checkAmount(value: number) {
  if (!Number.isSafeInteger(value) || value < 1 || value > MAX_AMOUNT) throw new Error('请输入有效的金额')
}

function checkEntryAmount(amount: number) {
  checkAmount(amount)
  if (amount > maxEntryAmountFen) throw new Error(entryAmountLimit)
}

function checkName(value: string) {
  if (!value.trim()) throw new Error('请输入名称')
  return value.trim()
}

function savedIcon(appearance: IconAppearance): IconAppearance {
  if (appearance.icon !== undefined && !isRecordIcon(appearance.icon)) throw new Error('请选择有效的图标')
  if (appearance.color !== undefined && !isIconColor(appearance.color)) throw new Error('请选择有效的主题色')
  return { icon: appearance.icon, iconLibrary: appearance.icon ? ICON_LIBRARY : undefined, color: appearance.color }
}

function importedCategoryIcon(name: string, type: BillType) {
  const query = searchKey(name)
  let icon = categoryIconFallback(type)
  let best = 0
  for (const key of iconKeys) {
    if (isBrandIcon(key)) continue
    const [label,,, keywords] = iconCatalog[key]
    for (const token of [label, ...keywords.split(/\s+/)]) {
      const word = searchKey(token)
      const score = query === word ? 100 + word.length : query.includes(word) ? word.length
        : query.length >= 2 && word.includes(query) ? query.length - .5 : 0
      if (score > best) { best = score; icon = key }
    }
  }
  return icon
}

// 实时查询复用 Dexie 的只读结果，只有来源变化时才重新整理对应列表。
function rowsFor<T>(table: Table<T, string>, compare?: (a: T, b: T) => number) {
  let previous: T[] | undefined
  let rows: T[]
  return async () => {
    const source = await table.toArray()
    if (source !== previous) {
      rows = compare ? [...source].sort(compare) : source
      previous = source
    }
    return rows
  }
}

const byName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name, 'zh-CN')
const readCategories = rowsFor(db.categories, (a, b) => a.order - b.order || byName(a, b))
const readSubscriptions = rowsFor(db.subscriptions)
const readRenewals = rowsFor(db.renewals)
const readBudgets = rowsFor(db.budgets)
const readTemplates = rowsFor(db.templates, byName)
const readGear = rowsFor(db.gear)

const readDayStats = (() => {
  let previous: DayStat[] | undefined
  let rows: DayStat[] = []
  let billCount = 0
  return async () => {
    const source = await db.dailyStats.toArray()
    if (source !== previous) {
      let count = 0
      for (const row of source) count += row.count
      rows = source
      billCount = count
      previous = source
    }
    return { dayStats: rows, billCount }
  }
})()

// 首页只需要首笔日期、上月同期、本月和未来的记录（小组件、提醒和月份上限）。
async function readHomeStats(today: string) {
  const start = shiftMonth(today.slice(0, 7), -1) + '-01'
  const [first, recent, billCount] = await Promise.all([
    db.dailyStats.where('date').below(start).first(),
    db.dailyStats.where('date').aboveOrEqual(start).toArray(),
    db.bills.count(),
  ])
  if (!first) return { dayStats: recent, billCount }
  // 只有整段每天都有记录，连续记账才可能延伸到更早月份。
  if (recent[daysBetween(start, today)]?.date === today) return readDayStats()
  return { dayStats: [first, ...recent], billCount }
}

function bookSettings(row?: SettingsRow): BookSettings {
  return {
    suggestionsEnabled: row?.suggestionsEnabled ?? true,
    quickAmountsFen: row?.quickAmountsFen ?? [],
    reminder: row?.reminder ?? defaultReminder,
    gearCategories: row?.gearCategories ?? defaultGearCategories,
    recentSearches: row?.recentSearches ?? [],
  }
}

async function ensureSettings(): Promise<SettingsRow> {
  const row = await db.settings.get('app')
  if (row) return row
  const fresh: SettingsRow = { id: 'app' }
  await db.settings.put(fresh)
  return fresh
}

export type LinkedData = Pick<BookData, 'subscriptions' | 'renewals' | 'gear'>
export type LedgerData = Omit<BookData, keyof LinkedData>

async function queryLedger(homeDate?: string): Promise<LedgerData> {
  const [stats, categories, settings, budgets, templates] = await Promise.all([
    homeDate ? readHomeStats(homeDate) : readDayStats(), readCategories(), db.settings.get('app'), readBudgets(), readTemplates(),
  ])
  return { ...stats, categories, budgets, templates, settings: bookSettings(settings) }
}

async function linkedGear() {
  const [bought, sold] = await Promise.all([
    db.gear.orderBy('purchaseBillIds').primaryKeys(),
    db.gear.orderBy('soldBillId').primaryKeys(),
  ])
  const items = await db.gear.bulkGet([...new Set([...bought, ...sold])])
  return items.filter(item => item !== undefined)
}

async function homeContracts() {
  const subscriptions = await db.subscriptions.where('status').equals('active').toArray()
  // 普通续费只看下次扣款日。试用提醒和有限期数还需要已缴记录。
  const ids = subscriptions.filter(item => item.trialEndDate || item.totalPeriods !== undefined).map(item => item.id)
  const renewals = ids.length ? await db.renewals.where('subscriptionId').anyOf(ids).toArray() : []
  return { subscriptions, renewals }
}

async function queryLinks(full: boolean): Promise<LinkedData> {
  if (!full) {
    const [contracts, gear] = await Promise.all([homeContracts(), linkedGear()])
    return { ...contracts, gear }
  }
  const [subscriptions, renewals, gear] = await Promise.all([readSubscriptions(), readRenewals(), readGear()])
  return { subscriptions, renewals, gear }
}

async function readBillsInRange(start: string, end: string): Promise<Bill[]> {
  return db.bills.where('date').between(start, end, true, true).toArray()
}

async function readBillsByAmount(amountFen: number, start: string, end: string) {
  return db.bills.where('[amountFen+date]').between([amountFen, start], [amountFen, end], true, true).toArray()
}

async function readBillsByCategory(categoryId: string, start = '', end = '\uffff'): Promise<Bill[]> {
  return db.bills.where('[categoryId+date]').between([categoryId, start], [categoryId, end], true, true).toArray()
}

async function readBillsByCategories(categoryIds: readonly string[], start = '', end = '\uffff'): Promise<Bill[]> {
  if (!categoryIds.length) return []
  const groups = await Promise.all(categoryIds.map(categoryId =>
    db.bills.where('[categoryId+date]').between([categoryId, start], [categoryId, end], true, true).toArray()))
  return groups.flat()
}

async function readBillsByIds(ids: readonly string[]): Promise<Bill[]> {
  const unique = [...new Set(ids)]
  if (!unique.length) return []
  const rows = await db.bills.bulkGet(unique)
  return rows.filter((row): row is Bill => !!row)
}

async function readTemplateUsage(): Promise<TemplateUsage> {
  const usage: TemplateUsage = new Map()
  const ids = await db.templates.toCollection().primaryKeys()
  await Promise.all(ids.map(async id => {
    const uses = db.bills.where('[templateId+createdAt]').between([id, ''], [id, '\uffff'], true, true)
    const [count, last] = await Promise.all([uses.clone().count(), uses.last()])
    if (last) usage.set(id, { count, latest: last.createdAt })
  }))
  return usage
}

async function readCategoryNoteSummary(categoryId: string): Promise<CategoryNoteSummary[]> {
  const cached = await db.noteStats.get(categoryId)
  if (cached) return [...cached.values()]
  return db.transaction('rw', db.noteStats, db.bills, async () => {
    let rows = await db.noteStats.get(categoryId)
    if (!rows) {
      rows = new Map()
      for (const bill of await readBillsByCategory(categoryId)) addNote(rows, bill)
      await db.noteStats.put(rows, categoryId)
    }
    return [...rows.values()]
  })
}

async function readAmountSummary(categoryId: string, today: string) {
  const cached = await db.amountStats.get(categoryId)
  if (cached?.today === today) return cached
  return db.transaction('rw', db.amountStats, db.bills, async () => {
    const summary = emptyAmountSummary(today)
    for (const bill of await readBillsByCategory(categoryId, summary.start, today)) addAmount(summary, bill)
    await db.amountStats.put(summary, categoryId)
    return summary
  })
}

async function countItemBills(categoryId: string, itemId: string): Promise<number> {
  return db.bills.where('[categoryId+date]').between([categoryId, ''], [categoryId, '\uffff'], true, true)
    .filter(row => row.itemId === itemId).count()
}

async function scanBillsReverse(
  options: { start?: string; end?: string; categoryId?: string; chunkSize?: number },
  onChunk: (rows: Bill[], done: boolean) => boolean | void,
): Promise<void> {
  const start = options.start ?? ''
  const end = options.end ?? '\uffff'
  const chunkSize = options.chunkSize ?? 800
  let upperDate = end
  let seenOnUpper = new Set<string>()
  while (true) {
    const collection = options.categoryId
      ? db.bills.where('[categoryId+date]').between([options.categoryId, start], [options.categoryId, upperDate], true, true)
      : db.bills.where('date').between(start, upperDate, true, true)
    const batch = await collection.reverse().limit(chunkSize + seenOnUpper.size).toArray()
    const fresh: Bill[] = []
    for (const row of batch) {
      if (row.date === upperDate && seenOnUpper.has(row.id)) continue
      fresh.push(row)
    }
    const done = batch.length < chunkSize + seenOnUpper.size
    const keepGoing = onChunk(fresh, done)
    if (done || keepGoing === false) return
    const lastDate = batch[batch.length - 1].date
    if (lastDate === upperDate) {
      for (const row of batch) if (row.date === upperDate) seenOnUpper.add(row.id)
    } else {
      upperDate = lastDate
      seenOnUpper = new Set()
      for (const row of batch) if (row.date === lastDate) seenOnUpper.add(row.id)
    }
  }
}

async function querySnapshot(): Promise<Snapshot> {
  const [bills, categories, subscriptions, renewals, settings, budgets, templates, gear] = await Promise.all([
    db.bills.toArray(), readCategories(), readSubscriptions(), readRenewals(), db.settings.get('app'),
    readBudgets(), readTemplates(), readGear(),
  ])
  return {
    bills, categories, subscriptions, renewals, budgets, templates, gear,
    settings: bookSettings(settings),
  }
}

const readSnapshot = () => db.transaction('r', tables, querySnapshot)

async function checkCategoryRef(categoryId: string, type: BillType, itemId?: string, original?: { categoryId: string; itemId?: string }) {
  const category = await db.categories.get(categoryId)
  if (!category || category.type !== type) throw new Error('请选择对应的分类')
  if (category.disabled && categoryId !== original?.categoryId) throw new Error('分类已停用，请重新选择')
  if (itemId !== undefined) {
    const project = category.items?.find(row => row.id === itemId)
    if (!project || (project.disabled && (categoryId !== original?.categoryId || itemId !== original.itemId))) {
      throw new Error('请选择当前分类的启用项目')
    }
  }
}

async function readBillUndo(): Promise<BillUndoInfo | undefined> {
  const record = await db.undo.get('latest')
  if (record) return { id: record.id, kind: record.kind, count: record.count }
}

async function rememberBillChange(kind: BillUndoInfo['kind'], before: Bill[], after: Bill[], link?: BillUndoRecord['link']) {
  const change = { id: id(), kind, count: Math.max(before.length, after.length) }
  const previous = await db.undo.get('latest')
  await db.undo.put({ ...change, key: 'latest', before, after, link })
  await removeUnused(undoImages(previous))
  return change
}

async function checkGearDates(item: GearItem) {
  if (item.purchaseDate > localDate() || (item.endDate && item.endDate > localDate())) throw new Error('请选择今天或之前的日期')
  if (item.endDate && item.endDate < item.purchaseDate) throw new Error('结束日期须在购入当天或之后')
  if (item.parentId) {
    const parent = await db.gear.get(item.parentId)
    if (!parent || (parent.endDate && (item.endDate ?? item.purchaseDate) > parent.endDate)) throw new Error('请核对整机结束日期')
  }
  const end = item.endDate
  if (end && item.kind === 'computer' && await db.gear.filter(part =>
    part.parentId === item.id && (part.endDate ?? part.purchaseDate) > end).first()) throw new Error('结束日期早于配件记录')
}

// 同一装备可能同时命中多笔购入和出售账单，删除与撤销都只处理一次。
async function gearForBills(ids: string[]) {
  const lookup = (index: 'purchaseBillIds' | 'soldBillId') => {
    const where = db.gear.where(index)
    return (ids.length === 1 ? where.equals(ids[0]) : where.anyOf(ids)).toArray()
  }
  const [purchases, sales] = await Promise.all([lookup('purchaseBillIds'), lookup('soldBillId')])
  const unique = new Map<string, GearItem>()
  for (const item of purchases) unique.set(item.id, item)
  for (const item of sales) unique.set(item.id, item)
  return [...unique.values()]
}

async function deleteBills(ids: string[], strict = true) {
  return db.transaction('rw', imageStores, async () => {
    const unique = [...new Set(ids)]
    const records = await db.bills.bulkGet(unique)
    const rows = records.filter((row): row is Bill => !!row)
    if (strict && rows.length !== unique.length) throw new Error('部分账单已变更，请重新选择')
    if (!rows.length) return
    const removed = new Set(rows.map(row => row.id))
    const linked = await gearForBills([...removed])
    const items = linked.map(before => {
      const kept = before.purchaseBillIds?.filter(billId => !removed.has(billId))
      const after = { ...before, purchaseBillIds: kept?.length ? kept : undefined,
        soldBillId: removed.has(before.soldBillId ?? '') ? undefined : before.soldBillId }
      return { before, after }
    })
    for (const { after } of items) await db.gear.put(after)
    await db.bills.bulkDelete([...removed])
    await applyDayStats(rows, [])
    const change = await rememberBillChange('delete', rows, [], items.length ? { type: 'gearSync', items } : undefined)
    await invalidateEntryStats(rows.map(row => row.categoryId))
    return change
  })
}

async function changeBillCategory(ids: string[], categoryId: string) {
  return db.transaction('rw', [...imageStores, db.categories], async () => {
    const unique = [...new Set(ids)]
    if (!unique.length) return
    const category = await db.categories.get(categoryId)
    const records = await db.bills.bulkGet(unique)
    if (!category || category.disabled || records.some(row => !row || row.type !== category.type)) {
      throw new Error('请选择相同收支类型的账单和分类')
    }
    const rows = records.filter((row): row is Bill => !!row && row.categoryId !== categoryId)
    if (!rows.length) return
    const updated = rows.map(row => ({ ...row, categoryId, itemId: undefined }))
    await db.bills.bulkPut(updated)
    await invalidateEntryStats([categoryId, ...rows.map(row => row.categoryId)])
    const change = await rememberBillChange('category', rows, updated)
    return change
  })
}

async function updateBillNotes(ids: string[], note: string) {
  const trimmed = note.trim().slice(0, 200)
  return db.transaction('rw', imageStores, async () => {
    const unique = [...new Set(ids)]
    if (!unique.length) return
    const records = await db.bills.bulkGet(unique)
    const rows = records.filter((row): row is Bill => !!row && row.note !== trimmed)
    if (!rows.length) return
    const updated = rows.map(row => ({ ...row, note: trimmed }))
    await db.bills.bulkPut(updated)
    await db.noteStats.bulkDelete([...new Set(rows.map(row => row.categoryId))])
    const change = await rememberBillChange('note', rows, updated)
    return change
  })
}

async function undoBillChange(token: string) {
  return db.transaction('rw', [...imageStores, db.categories, db.renewals, db.settings], async () => {
    const change = await db.undo.get('latest')
    if (!change || change.id !== token) throw new Error('这项操作已无法撤销')
    const after = new Map(change.after.map(row => [row.id, row]))
    const before = new Map(change.before.map(row => [row.id, row]))
    const ids = [...new Set([...before.keys(), ...after.keys()])]
    const records = await db.bills.bulkGet(ids)
    if (records.some((row, index) => billFingerprint(row) !== billFingerprint(after.get(ids[index])))) {
      throw new Error('这些账单已发生变化，无法撤销')
    }
    const categories = [...new Set(change.before.map(row => row.categoryId))]
    const categoryRows = await db.categories.bulkGet(categories)
    if (categoryRows.some(row => !row)) {
      throw new Error('账单关联的分类已移除，无法撤销')
    }
    if (change.before.some(bill => bill.itemId && !categoryRows.find(row => row?.id === bill.categoryId)?.items?.some(item => item.id === bill.itemId))) {
      throw new Error('原项目已删除，无法撤销')
    }
    const link = change.link
    if (link?.type === 'purchase' || link?.type === 'sale') {
      const current = await db.gear.get(link.item.id)
      if (!current || JSON.stringify(current) !== JSON.stringify(link.item)) {
        throw new Error('装备已变更，无法撤销')
      }
      if (link.type === 'purchase') {
        if (await db.gear.filter(row => row.parentId === current.id).first()) throw new Error('装备已添加配件，无法撤销')
        await db.gear.delete(current.id)
      } else {
        await db.gear.update(current.id, { status: 'using', endDate: undefined, soldFen: undefined, soldBillId: undefined })
      }
    } else if (link?.type === 'gearSync') {
      for (const { before: prev, after: next } of link.items) {
        const current = await db.gear.get(next.id)
        if (!current || JSON.stringify(current) !== JSON.stringify(next)) throw new Error('装备已变更，无法撤销')
        await checkGearDates(prev)
        await db.gear.put(prev)
      }
    } else if (link?.type === 'renew' || link?.type === 'subscribe') {
      const current = await db.subscriptions.get(link.item.id)
      if (!current || JSON.stringify(current) !== JSON.stringify(link.item)) {
        throw new Error('契约已变更，无法撤销')
      }
      const renewal = await db.renewals.get(change.after[0].id)
      if (!renewal || renewal.subscriptionId !== current.id || renewal.dueDate !== link.dueDate ||
        await db.renewals.where('subscriptionId').equals(current.id).and(row =>
          row.id !== renewal.id && (link.type === 'subscribe' || row.dueDate >= renewal.dueDate)).first()) {
        throw new Error('缴费记录已变更，无法撤销')
      }
      await db.renewals.delete(renewal.id)
      if (link.type === 'subscribe') await db.subscriptions.delete(current.id)
      else await db.subscriptions.update(current.id, {
        nextRenewalDate: link.dueDate, stoppedAt: undefined,
        ...(link.previousStatus ? { status: link.previousStatus } : {}),
      })
    } else if (link?.type === 'schedule') {
      await updateMonthlyReminders(rows => rows.map(row => row.id === link.id && row.handledMonth === link.month
        ? { ...row, handledMonth: link.previous } : row))
    }
    await db.bills.bulkDelete(ids.filter(billId => !before.has(billId)))
    await db.bills.bulkPut(change.before)
    await applyDayStats(change.after, change.before)
    for (const row of change.before) {
      if (row.source === 'subscription') {
        if ((await db.renewals.get(row.id))?.subscriptionId !== row.subscriptionId) throw new Error('缴费关联已变更，无法撤销')
        await db.renewals.update(row.id, { amountFen: row.amountFen, paidDate: row.date })
      }
    }
    await db.undo.delete('latest')
    await removeUnused(undoImages(change))
    await invalidateEntryStats([...change.before, ...change.after].map(row => row.categoryId))
    return change.kind
  })
}

async function saveBillWithUndo(input: BillInput, existing?: Bill, templateId?: string, monthlyReminder?: { id: string; month: string }) {
  const { amountFen, type, categoryId, date, note } = input
  if (templateId || monthlyReminder) checkEntryAmount(amountFen)
  else checkAmount(amountFen)
  if (!validDate(date) || date > localDate()) throw new Error('请选择今天或之前的账单日期')

  const stores = [...imageStores, db.categories, db.renewals, db.templates, ...(monthlyReminder ? [db.settings] : [])]
  return db.transaction('rw', stores, async () => {
    await storeImage(input.imageId)
    const fields: BillInput = { itemId: input.itemId, amountFen, type, categoryId, date, note }
    if (input.imageId) fields.imageId = input.imageId
    if (input.excludeBudget) fields.excludeBudget = true
    if (!existing) {
      await checkCategoryRef(categoryId, type, input.itemId)
      let link: BillUndoRecord['link']
      if (monthlyReminder) {
        const settings = await db.settings.get('app')
        const schedule = settings?.reminder?.schedules?.find(row => row.id === monthlyReminder.id)
        if (!schedule?.enabled || schedule.categoryId !== categoryId || !await markMonthlyReminderHandled(monthlyReminder.id, monthlyReminder.month)) {
          throw new Error('这项提醒已处理或已变更')
        }
        link = { type: 'schedule', ...monthlyReminder, previous: schedule.handledMonth }
      }
      const bill: Bill = { ...fields, id: id(), source: 'manual', createdAt: new Date().toISOString() }
      if (templateId && await db.templates.get(templateId)) bill.templateId = templateId
      await db.bills.add(bill)
      await applyDayStats([], [bill])
      const undo = await rememberBillChange('save', [], [bill], link)
      await appendEntryStats(bill)
      return { bill, undo }
    }
    const current = await db.bills.get(existing.id)
    if (!current) throw new Error('这笔账单已删除')
    if (billFingerprint(current) !== billFingerprint(existing)) throw new Error('账单已在其他页面修改，请重新打开后编辑')
    await checkCategoryRef(categoryId, type, input.itemId, current)
    if (current.source === 'subscription') {
      if (type !== 'expense') throw new Error('契约扣款使用支出分类')
      if (await db.renewals.get(current.id)) await db.renewals.update(current.id, { amountFen, paidDate: date })
    }
    const updated = { ...current, ...fields }
    if (Object.hasOwn(input, 'imageId') && !input.imageId) delete updated.imageId
    if (Object.hasOwn(input, 'excludeBudget') && !input.excludeBudget) delete updated.excludeBudget
    await db.bills.put(updated)
    await applyDayStats([current], [updated])
    const linkedGear = await gearForBills([current.id])
    if (!linkedGear.length && amountFen !== current.amountFen) checkEntryAmount(amountFen)
    const syncedGear = []
    for (const before of linkedGear) {
      const sale = before.soldBillId === current.id
      if (type !== (sale ? 'income' : 'expense')) throw new Error('请先在装备详情解除关联，再更改收支方向')
      if ((!sale && before.kind === 'vehicle') || (current.amountFen === amountFen && current.date === date)) continue
      const after = sale ? { ...before, soldFen: amountFen, endDate: date } : { ...before, priceFen: amountFen, purchaseDate: date }
      await checkGearDates(after)
      await db.gear.put(after)
      syncedGear.push({ before, after })
    }
    const undo = await rememberBillChange('save', [current], [updated],
      syncedGear.length ? { type: 'gearSync', items: syncedGear } : undefined)
    await invalidateEntryStats([current.categoryId, updated.categoryId])
    return { bill: updated, undo }
  })
}

async function saveLinkedEntry(input: BillInput, link: EntryLink) {
  if (link.type === 'schedule') {
    return saveBillWithUndo(input, undefined, undefined, { id: link.schedule.id, month: input.date.slice(0, 7) })
  }
  const { date, amountFen, categoryId } = input
  if (date > localDate()) throw new Error('请选择今天或之前的日期')
  if (input.type !== (link.type === 'sale' ? 'income' : 'expense')) throw new Error('请选择对应的收支分类')
  const stores = [...imageStores, db.categories, db.renewals, db.settings, db.templates]
  return db.transaction('rw', stores, async () => {
    if (link.type === 'renew' || link.type === 'subscribe') {
      const subscription = link.type === 'renew' ? link.subscription : await saveSubscription({
        name: link.name, ...subscriptionAppearance(link.name), status: 'active', amountMinor: amountFen,
        currency: 'CNY', period: link.period, categoryId, itemId: input.itemId, startedAt: date, nextRenewalDate: date,
        trialEndDate: '', lastUsedDate: '', reminderDays: 3, note: '',
      })
      const bill = await confirmRenewal(subscription, amountFen, date, true, input)
      const updated = await db.subscriptions.get(subscription.id)
      if (!updated || updated.categoryId !== categoryId) throw new Error('契约分类已变更，请重新选择')
      const undo = await rememberBillChange('save', [], [bill], {
        type: link.type, item: updated, dueDate: subscription.nextRenewalDate,
        ...(link.type === 'renew' ? { previousStatus: subscription.status } : {}),
      })
      return { bill, undo }
    }
    const result = await saveBillWithUndo(input)
    let item: GearItem
    if (link.type === 'purchase') {
      item = await saveGear({ ...link.gear, priceFen: amountFen, purchaseDate: date }, { billId: result.bill.id })
    } else {
      const current = await db.gear.get(link.gear.id)
      if (!current || current.status !== 'using' || current.soldBillId) throw new Error('装备已变更，请重新选择')
      item = await saveGear({ ...current, status: 'sold', soldFen: amountFen, endDate: date }, { existingId: current.id })
      item.soldBillId = result.bill.id
      await db.gear.update(item.id, { soldBillId: item.soldBillId })
    }
    await db.undo.update('latest', { link: { type: link.type, item } })
    return result
  })
}

async function saveGearCategories(rows: GearCategory[], transferTo?: string) {
  const gearCategories = rows.map(row => {
    const name = checkName(row.name)
    const preset = defaultGearCategories.find(category => category.name === name)
    const usePreset = preset && !rows.some(category => category.id === preset.id)
    return { id: row.id || (usePreset ? preset.id : id()), name, ...savedIcon(row) }
  })
  if (!rows.length) throw new Error('请至少保留一个分类')
  if (new Set(gearCategories.map(row => searchKey(row.name))).size !== rows.length) throw new Error('此分类已存在')
  await db.transaction('rw', db.settings, db.gear, async () => {
    const ids = new Set(gearCategories.map(row => row.id))
    const settings = await ensureSettings()
    const removed = (settings.gearCategories ?? defaultGearCategories).filter(row => !ids.has(row.id))
    if (removed.some(row => specialGearKinds.has(row.id))) throw new Error('请保留装备专用分类')
    if (transferTo) {
      if (removed.length !== 1 || !ids.has(transferTo)) throw new Error('请重新选择转入分类')
      await db.gear.filter(row => row.kind === removed[0].id).modify({ kind: transferTo })
    } else if (removed.length && await db.gear.filter(row => !ids.has(row.kind)).first()) {
      throw new Error('请选择装备转入的分类')
    }
    await db.settings.update('app', { gearCategories })
  })
}

async function deleteGear(gearId: string) {
  await db.transaction('rw', imageStores, async () => {
    const current = await db.gear.get(gearId)
    if (!current) return
    await db.gear.filter(row => row.parentId === gearId).modify(part => {
      delete part.parentId
      if (current.status !== 'using' && part.status === 'using') {
        part.status = current.status
        part.endDate = current.endDate
        if (current.status === 'sold') part.soldFen = 0
      }
    })
    await db.gear.delete(gearId)
    if (current.imageId) await removeUnused([current.imageId])
  })
}

async function saveGear(input: GearInput, options: {
  existingId?: string; billId?: string; unlinkId?: string; syncPurchase?: boolean; syncSale?: boolean
  saleCategoryId?: string; purchaseCategoryId?: string
  replace?: { id: string; action: 'detach' | 'retired' | 'sold'; soldFen?: number }
} = {}) {
  const name = checkName(input.name)
  const { kind, priceFen, purchaseDate, status, endDate, soldFen, parentId } = input
  if (!gearStatuses.includes(status)) throw new Error('请选择装备状态')
  if (priceFen !== 0) checkAmount(priceFen)
  if (!validDate(purchaseDate)) throw new Error('请选择有效的购入日期')
  if (status !== 'using' && !validDate(endDate)) throw new Error('请选择有效的结束日期')
  if (status === 'sold') {
    if (soldFen !== 0) checkAmount(soldFen ?? 0)
  }
  return db.transaction('rw', [...imageStores, db.settings, db.categories, db.renewals, db.templates], async () => {
    const settings = await ensureSettings()
    if (!(settings.gearCategories ?? defaultGearCategories).some(row => row.id === kind)) throw new Error('请选择装备分类')
    const current = options.existingId ? await db.gear.get(options.existingId) : undefined
    if (options.existingId && !current) throw new Error('这件装备已删除')
    const parts = current ? await db.gear.filter(row => row.parentId === current.id).toArray() : []
    if (parentId) {
      const parent = await db.gear.get(parentId)
      if (!parent || parent.kind !== 'computer' || kind !== 'hardware' || parent.parentId || parent.id === current?.id || parts.length) {
        throw new Error('请选择独立装备')
      }
      if (parent.status !== 'using' && (current?.parentId !== parentId || !endDate)) {
        throw new Error('请核对整机结束日期')
      }
    }
    if (kind !== 'vehicle' && (current?.purchaseBillIds?.length ?? 0) > 1) throw new Error('多笔购车账单已关联，请保留车辆分类')
    if (parts.length && kind !== 'computer') throw new Error('请先移出配件')
    const categories = await db.categories.toArray()
    const item: GearItem = {
      ...input, ...savedIcon(input), name, note: input.note.trim(), id: current?.id ?? id(),
      createdAt: current?.createdAt ?? new Date().toISOString(),
      platform: kind === 'game' ? input.platform?.trim() : undefined,
      soldFen: status === 'sold' ? soldFen : undefined,
      endDate: status === 'using' ? undefined : endDate,
      purchaseBillIds: current?.purchaseBillIds, soldBillId: current?.soldBillId,
    }

    if (status !== 'sold') item.soldBillId = undefined
    if (options.unlinkId) {
      if (item.soldBillId === options.unlinkId) item.soldBillId = undefined
      else {
        const kept = item.purchaseBillIds?.filter(billId => billId !== options.unlinkId)
        item.purchaseBillIds = kept?.length ? kept : undefined
      }
    }
    if (current && item.purchaseBillIds?.length && kind !== 'vehicle' &&
      (priceFen !== current.priceFen || purchaseDate !== current.purchaseDate)) throw new Error('请在购入账单修改金额和日期')
    if (current && item.soldBillId && (soldFen !== current.soldFen || endDate !== current.endDate)) {
      throw new Error('请在出售账单修改金额和日期')
    }
    if (options.billId) {
      const bill = await db.bills.get(options.billId)
      if (!bill || bill.subscriptionId) throw new Error('请重新选择账单')
      if ((await gearForBills([bill.id])).length) {
        throw new Error('这笔账单已关联装备')
      }
      if (bill.type === 'income') {
        if (status !== 'sold' || item.soldBillId || !current) throw new Error('请选择出售收入')
        item.soldBillId = bill.id
        item.soldFen = bill.amountFen
        item.endDate = bill.date
      } else {
        if (item.purchaseBillIds?.length || !gearKindForBill(categories.find(row => row.id === bill.categoryId), bill.itemId)) {
          throw new Error('请选择一笔装备支出')
        }
        item.purchaseBillIds = [bill.id]
        if (kind !== 'vehicle') {
          item.priceFen = bill.amountFen
          item.purchaseDate = bill.date
        }
      }
    }
    await checkGearDates(item)

    async function recordGearBill(type: BillType, amountFen: number, date: string, title = name) {
      const selected = type === 'income' ? options.saleCategoryId : options.purchaseCategoryId
      const category = selected ? categories.find(row => row.type === type && row.id === selected)
        : gearBillCategory(categories, kind, type)
      if (!category) throw new Error(type === 'income' ? '请选择收入分类' : '请选择支出分类')
      const { bill } = await saveBillWithUndo({
        type, amountFen, date, categoryId: category.id,
        itemId: type === 'expense' ? gearPurchaseItem(category, kind) : undefined,
        note: type === 'expense' ? title : title + '回血',
      })
      return bill.id
    }

    if (options.syncPurchase && !item.purchaseBillIds?.length) {
      item.purchaseBillIds = [await recordGearBill('expense', priceFen, purchaseDate)]
    }
    const replacement = options.replace
    if (replacement) {
      const old = await db.gear.get(replacement.id)
      if (!old || current || !parentId || old.parentId !== parentId || old.status !== 'using') throw new Error('原配件已变更')
      if (replacement.action === 'detach') {
        await db.gear.update(old.id, { parentId: undefined })
      } else {
        if (purchaseDate < old.purchaseDate) throw new Error('更换日期早于原配件购入日期')
        const sale = replacement.action === 'sold' ? replacement.soldFen : undefined
        if (replacement.action === 'sold') {
          if (sale !== 0) checkAmount(sale ?? 0)
        }
        const soldBillId = options.syncSale && sale ? await recordGearBill('income', sale, purchaseDate, old.name) : undefined
        await db.gear.update(old.id, { status: replacement.action, endDate: purchaseDate, soldFen: sale, soldBillId })
      }
    }
    if (options.syncSale && status === 'sold' && endDate && (!item.soldBillId || !await db.bills.get(item.soldBillId))) {
      item.soldBillId = await recordGearBill('income', soldFen ?? 0, endDate)
    }
    await storeImage(item.imageId)
    await db.gear.put(item)
    if (current?.imageId && current.imageId !== item.imageId) await removeUnused([current.imageId])
    return item
  })
}

async function saveCategory(input: Omit<Category, 'id' | 'order'>, existingId?: string, transfers = new Map<string, string>()) {
  const name = checkName(input.name)
  const appearance = savedIcon({ ...input, icon: input.icon ?? categoryIconFallback(input.type) })
  const items = input.items?.map(row => ({ id: checkName(row.id), name: checkName(row.name), icon: savedIcon(row).icon, disabled: row.disabled }))
  if (items?.length && (input.type !== 'expense' || new Set(items.map(row => row.id)).size !== items.length
    || new Set(items.map(row => row.name)).size !== items.length)) throw new Error('请检查项目名称是否重复')
  return db.transaction('rw', [...entryStores, db.categories, db.settings, db.bills, db.templates, db.subscriptions], async () => {
    const settings = await ensureSettings()
    const siblings = await db.categories.filter(row => row.type === input.type).toArray()
    if (siblings.some(row => row.id !== existingId && row.name === name)) throw new Error('此名称已存在')
    if (existingId) {
      const current = siblings.find(row => row.id === existingId)
      if (!current) throw new Error('这个分类已删除')
      if (input.disabled && !siblings.some(row => row.id !== current.id && !row.disabled)) {
        throw new Error('收入和支出各需保留一个启用中的分类')
      }
      if (input.disabled && settings.reminder?.schedules?.some(row => row.enabled && row.categoryId === current.id)) {
        throw new Error('请先关闭或更换使用该分类的固定提醒')
      }
      const projects = items ?? current.items ?? []
      const removed = current.items?.filter(row => !projects.some(next => next.id === row.id)) ?? []
      for (const source of removed) {
        const target = transfers.get(source.id)
        if (target && !projects.some(row => row.id === target && !row.disabled)) throw new Error('请重新选择转入项目')
        const references: Table<Bill | Template | Subscription, string>[] = [db.bills, db.templates, db.subscriptions]
        for (const table of references) {
          const linked = table.where('categoryId').equals(current.id).filter(row => row.itemId === source.id)
          if (target) await linked.modify({ itemId: target })
          else if (await linked.first()) throw new Error('账单、契约或模板仍在使用该项目')
        }
      }
      if (removed.length) await invalidateEntryStats([current.id])
      const disabled = new Set(projects.filter(row => row.disabled).map(row => row.id))
      if ((input.disabled || disabled.size) && await db.subscriptions.where('categoryId').equals(current.id)
        .filter(row => row.status === 'active' && (!!input.disabled || disabled.has(row.itemId ?? ''))).first()) {
        throw new Error('请先暂停契约或更换契约使用的分类和项目')
      }
      await db.categories.update(current.id, { name, ...appearance, disabled: input.disabled, items: items ?? current.items })
      return current.id
    }
    const order = siblings.reduce((max, row) => Math.max(max, row.order), -1) + 1
    return db.categories.add({ ...input, items, ...appearance, id: id(), name, order })
  })
}

async function moveCategory(category: Category, step: number) {
  await db.transaction('rw', db.categories, async () => {
    const rows = await db.categories.filter(row => row.type === category.type).toArray()
    rows.sort((a, b) => a.order - b.order || a.name.localeCompare(b.name, 'zh-CN'))
    const index = rows.findIndex(row => row.id === category.id)
    const next = index + step
    if (index < 0 || next < 0 || next >= rows.length) return
    const [moved] = rows.splice(index, 1)
    rows.splice(next, 0, moved)
    await db.categories.bulkPut(rows.map((row, order) => ({ ...row, order })))
  })
}

async function deleteCategory(category: Category) {
  await db.transaction('rw', [db.categories, db.bills, db.subscriptions, db.budgets, db.templates, db.settings], async () => {
    const current = await db.categories.get(category.id)
    if (!current) return
    const [billCount, subscriptionCount, typeCount, budgets, templateCount, settings] = await Promise.all([
      db.bills.where('categoryId').equals(category.id).count(),
      db.subscriptions.where('categoryId').equals(category.id).count(),
      db.categories.filter(row => row.type === current.type && !row.disabled).count(),
      db.budgets.where('categoryId').equals(category.id).toArray(),
      db.templates.where('categoryId').equals(category.id).count(),
      db.settings.get('app'),
    ])
    if (billCount || subscriptionCount) throw new Error('请先将使用此分类的账单和契约改为其他分类')
    if (templateCount) throw new Error('请先修改使用此分类的模板')
    const active = budgets.find(row => row.amountFen > 0)
    const month = active?.month ?? budgets.filter(row => row.month < '9999-12')
      .map(row => shiftMonth(row.month, 1)).find(key => budgetsForMonth(budgets, key).length)
    if (month) throw new Error('请先删除 ' + month + ' 的分类预算')
    if (settings?.reminder?.schedules?.some(row => row.categoryId === category.id)) throw new Error('请先修改使用此分类的固定收支提醒')
    if (!current.disabled && typeCount <= 1) throw new Error('收入和支出各需保留一个启用中的分类')
    await db.budgets.bulkDelete(budgets.map(row => row.id))
    await db.categories.delete(category.id)
  })
}

async function saveSuggestionsEnabled(enabled: boolean) {
  await db.transaction('rw', db.settings, async () => {
    await ensureSettings()
    await db.settings.update('app', { suggestionsEnabled: enabled })
  })
}

async function setQuickAmount(amountFen: number, enabled: boolean) {
  checkAmount(amountFen)
  await db.transaction('rw', db.settings, async () => {
    const settings = await ensureSettings()
    const amounts = new Set(settings.quickAmountsFen)
    if (enabled) amounts.add(amountFen)
    else amounts.delete(amountFen)
    await db.settings.update('app', { quickAmountsFen: [...amounts] })
  })
}

async function saveReminder(changes: { enabled?: boolean; time?: string }) {
  if (changes.time !== undefined && !validReminderTime(changes.time)) throw new Error('请选择有效的提醒时间')
  await db.transaction('rw', db.settings, async () => {
    const settings = await ensureSettings()
    const current = settings.reminder ?? defaultReminder
    const reminder = {
      ...current,
      time: changes.time ?? current.time,
      enabledSince: changes.enabled === undefined ? current.enabledSince
        : changes.enabled ? current.enabledSince ?? localDate() : null,
    }
    await db.settings.update('app', { reminder })
  })
}

async function dismissReminder(today: string, daily: boolean, missed: boolean) {
  await db.transaction('rw', db.settings, async () => {
    const settings = await db.settings.get('app')
    if (!settings?.reminder?.enabledSince || today !== localDate()) return
    const reminder = { ...settings.reminder }
    if (daily) reminder.dailyDismissedOn = today
    if (missed) reminder.missedDismissedOn = today
    await db.settings.update('app', { reminder })
  })
}

function updateMonthlyReminders(change: (rows: MonthlyReminder[]) => MonthlyReminder[]) {
  return db.transaction('rw', db.settings, async () => {
    const settings = await ensureSettings()
    const reminder = settings.reminder ?? defaultReminder
    const current = reminder.schedules ?? []
    const schedules = change(current)
    if (schedules === current) return false
    await db.settings.update('app', { reminder: { ...reminder, schedules } })
    return true
  })
}

async function saveMonthlyReminder(input: Omit<MonthlyReminder, 'id' | 'handledMonth'>, existingId?: string) {
  const { dayOfMonth, type, categoryId, amountFen, enabled } = input
  const title = checkName(input.title)
  if (input.startMonth !== undefined && !validDate(input.startMonth + '-01')) throw new Error('请选择有效的提醒月份')
  if (input.time !== undefined && !validReminderTime(input.time)) throw new Error('请选择有效的提醒时间')
  if (!Number.isInteger(dayOfMonth) || dayOfMonth < 1 || dayOfMonth > 31) throw new Error('请选择每月提醒日期')
  if (amountFen !== undefined) checkEntryAmount(amountFen)
  const note = input.note?.trim() || undefined

  return db.transaction('rw', [db.settings, db.categories], async () => {
    const category = await db.categories.get(categoryId)
    if (category?.type !== type || category.disabled) throw new Error('请选择启用中的分类')
    return updateMonthlyReminders(rows => {
      const current = rows.find(row => row.id === existingId)
      if (existingId && !current) throw new Error('这项提醒已删除')
      const schedule = { id: current?.id ?? id(), startMonth: current ? current.startMonth : input.startMonth ?? localDate().slice(0, 7), title, dayOfMonth, time: input.time, type, categoryId, amountFen, note,
        enabled: current?.enabled ?? enabled, handledMonth: current?.handledMonth }
      return current ? rows.map(row => row.id === current.id ? schedule : row) : [...rows, schedule]
    })
  })
}

function setMonthlyReminderEnabled(reminderId: string, enabled: boolean) {
  return db.transaction('rw', db.settings, db.categories, async () => {
    if (enabled) {
      const row = (await db.settings.get('app'))?.reminder?.schedules?.find(item => item.id === reminderId)
      if (!row || (await db.categories.get(row.categoryId))?.disabled) throw new Error('请先为提醒更换已停用的分类')
    }
    const month = localDate().slice(0, 7)
    return updateMonthlyReminders(rows => rows.map(row => row.id === reminderId ? {
      ...row, enabled, startMonth: enabled && !row.enabled && (!row.startMonth || row.startMonth < month) ? month : row.startMonth,
    } : row))
  })
}

function deleteMonthlyReminder(reminderId: string) {
  return updateMonthlyReminders(rows => rows.filter(row => row.id !== reminderId))
}

function markMonthlyReminderHandled(reminderId: string, month: string) {
  if (!validDate(month + '-01')) throw new Error('请选择有效的月份')
  return updateMonthlyReminders(rows => {
    const schedule = rows.find(row => row.id === reminderId)
    const now = new Date()
    const current = localDate(now).slice(0, 7)
    if (!schedule || !pendingMonth(schedule, month) || month > current) return rows
    if (month < current && !dueReminderDate(schedule, now)?.startsWith(month)) return rows
    return rows.map(row => row === schedule ? { ...row, handledMonth: month } : row)
  })
}

async function checkTerm(item: Subscription) {
  const paid = item.totalPeriods ? await db.renewals.where('subscriptionId').equals(item.id).count() : 0
  if (!remainingPeriods(item, paid)) throw new Error('契约已结束，请先调整结束日期或总期数')
  nextRenewal(item.nextRenewalDate, item.period, item.renewalDay)
}

async function saveSubscription(input: SubscriptionInput, existing?: Subscription) {
  const name = checkName(input.name)
  checkAmount(input.amountMinor)
  if (!validPeriod(input.period)) throw new Error('请填写有效的扣费周期')
  if (!validDate(input.nextRenewalDate) || (input.endDate !== undefined && !validDate(input.endDate))
    || (input.trialEndDate && !validDate(input.trialEndDate))
    || (input.startedAt !== undefined && (!validDate(input.startedAt) || input.startedAt > localDate()))
    || (input.lastUsedDate && (!validDate(input.lastUsedDate) || input.lastUsedDate > localDate()))) {
    throw new Error('请选择有效的日期')
  }
  if (!Number.isInteger(input.reminderDays) || input.reminderDays < 0 || input.reminderDays > 365) {
    throw new Error('提前提醒天数须为 0 到 365 的整数')
  }
  if (input.totalPeriods !== undefined && (!Number.isInteger(input.totalPeriods) || input.totalPeriods < 1 || input.totalPeriods > 600)) {
    throw new Error('总期数须为 1 到 600 的整数')
  }

  return db.transaction('rw', [...imageStores, db.categories, db.renewals], async () => {
    const current = existing && await db.subscriptions.get(existing.id)
    if (existing && !current) throw new Error('这项契约已删除')
    await checkCategoryRef(input.categoryId, 'expense', input.itemId, input.status === 'active' ? undefined : current)
    if (current && current.nextRenewalDate !== existing?.nextRenewalDate) {
      throw new Error('扣款日期已更新，请重新打开后编辑')
    }
    if (current && current.nextRenewalDate !== input.nextRenewalDate) {
      const history = await db.renewals.where('subscriptionId').equals(current.id).toArray()
      if (history.some(row => row.dueDate >= input.nextRenewalDate)) {
        throw new Error('下次扣款日期须晚于已确认的扣款周期')
      }
    }
    const defaultDay = current?.nextRenewalDate === input.nextRenewalDate && typeof current.period === 'number'
      ? current.renewalDay : Number(input.nextRenewalDate.slice(8))
    const renewalDay = input.renewalDay ?? defaultDay
    if (!Number.isInteger(renewalDay) || renewalDay < 1 || renewalDay > 31) throw new Error('请选择有效的扣款日')
    const item = { ...input, ...savedIcon(input), icon: input.icon, name, id: current?.id ?? id(), renewalDay, stoppedAt: current?.stoppedAt }
    const imageId = Object.hasOwn(input, 'imageId') ? input.imageId : current?.imageId
    if (imageId !== undefined) item.imageId = imageId
    else delete item.imageId
    if (item.endDate && item.startedAt && item.endDate < item.startedAt) throw new Error('结束日期不能早于开始日期')
    if (item.status === 'active') {
      if (item.endDate && item.endDate < item.nextRenewalDate) throw new Error('结束日期不能早于下次扣款日期')
      await checkTerm(item)
    }
    await storeImage(item.imageId)
    await db.subscriptions.put(item)
    if (current?.imageId && current.imageId !== item.imageId) await removeUnused([current.imageId])
    return item
  })
}

async function deleteSubscription(item: Subscription) {
  await db.transaction('rw', [...imageStores, db.renewals], async () => {
    const current = await db.subscriptions.get(item.id)
    if (!current) return
    const affected = new Set<string>()
    for (const row of await db.renewals.where('subscriptionId').equals(item.id).toArray()) {
      const bill = await db.bills.get(row.id)
      if (bill) affected.add(bill.categoryId)
      await db.bills.update(row.id, { source: row.originalSource ?? 'manual', subscriptionId: undefined })
      await db.renewals.delete(row.id)
    }
    await invalidateEntryStats(affected)
    await db.subscriptions.delete(item.id)
    if (current.imageId) await removeUnused([current.imageId])
  })
}

async function updateSubscription(subId: string, changes: Partial<Pick<Subscription, 'status' | 'lastUsedDate' | 'nextRenewalDate'>>) {
  await db.transaction('rw', db.subscriptions, db.renewals, db.categories, async () => {
    const current = await db.subscriptions.get(subId)
    if (!current) throw new Error('这项契约已删除')
    const next: Partial<Subscription> = { ...changes }
    if (changes.status) next.stoppedAt = changes.status === 'active' ? undefined : localDate()
    if (changes.nextRenewalDate !== undefined) {
      if (!validDate(changes.nextRenewalDate) || changes.status !== 'active'
        || await db.renewals.where('subscriptionId').equals(subId).and(r => r.dueDate >= changes.nextRenewalDate!).first())
        throw new Error('下次日期须晚于已缴期次')
    }
    if ('status' in changes && changes.status === 'active') {
      await checkCategoryRef(current.categoryId, 'expense', current.itemId)
      await checkTerm({ ...current, ...next })
    }
    await db.subscriptions.update(subId, next)
  })
}

async function advanceCycle(item: Subscription, nextRenewalDate = nextRenewal(item.nextRenewalDate, item.period, item.renewalDay)) {
  if (!validDate(nextRenewalDate) || nextRenewalDate <= item.nextRenewalDate) throw new Error('下次日期须晚于本期')
  const paid = item.totalPeriods ? await db.renewals.where('subscriptionId').equals(item.id).count() : 0
  const finished = !remainingPeriods({ ...item, nextRenewalDate }, paid)
  await db.subscriptions.update(item.id, {
    nextRenewalDate, ...(finished ? { status: 'cancelled' as const, stoppedAt: localDate() } : {}),
  })
}

async function skipRenewal(selected: Subscription) {
  await db.transaction('rw', db.subscriptions, db.renewals, async () => {
    const item = await db.subscriptions.get(selected.id)
    if (!item || item.status !== 'active' || item.nextRenewalDate !== selected.nextRenewalDate) {
      throw new Error('契约已更新，请重新查看')
    }
    await advanceCycle(item)
  })
}

async function managePayments(target: Subscription, entries: {
  dueDate: string; bill?: Bill; amountFen?: number; paidDate?: string
}[], previous?: Renewal, restore = false, deletePaymentBill = false) {
  return db.transaction('rw', [...imageStores, db.renewals, db.categories], async () => {
    const item = await db.subscriptions.get(target.id)
    if (!item || item.nextRenewalDate !== target.nextRenewalDate || item.status !== target.status) throw new Error('契约已更新，请重新选择')
    const editing = previous?.subscriptionId === item.id
    const historical = entries.filter(entry => entry.dueDate < item.nextRenewalDate).length
    const addedHistory = historical - Number(editing && entries.length > 0)
    if (item.totalPeriods && addedHistory) {
      item.totalPeriods += addedHistory
      if (item.totalPeriods > 600) throw new Error('缴费记录和剩余期数合计最多 600 期')
      if (item.totalPeriods < 1) throw new Error('请先调整剩余期数')
      await db.subscriptions.update(item.id, { totalPeriods: item.totalPeriods })
    }
    if (previous) {
      const row = await db.renewals.get(previous.id)
      const origin = await db.subscriptions.get(previous.subscriptionId)
      if (!origin || !row || row.subscriptionId !== previous.subscriptionId || row.dueDate !== previous.dueDate
        || row.paidDate !== previous.paidDate || row.amountFen !== previous.amountFen) throw new Error('缴费记录已变更')
      const oldBill = await db.bills.get(row.id)
      if (oldBill) await invalidateEntryStats([oldBill.categoryId])
      if (oldBill && deletePaymentBill && !entries.length) {
        await db.bills.delete(row.id)
        await applyDayStats([oldBill], [])
        if (oldBill.imageId) await removeUnused([oldBill.imageId])
      } else if (oldBill) await db.bills.update(row.id, { source: row.originalSource ?? 'manual', subscriptionId: undefined })
      await db.renewals.delete(row.id)
      if (!restore && (!editing || !entries.length) && origin.totalPeriods && origin.totalPeriods > 1) {
        await db.subscriptions.update(origin.id, { totalPeriods: origin.totalPeriods - 1 })
      }
      if (restore && (!editing || !entries.length)) {
        if (origin.endDate && row.dueDate > origin.endDate) throw new Error('该期已超过契约结束日期')
        if (origin.status === 'cancelled') await checkCategoryRef(origin.categoryId, 'expense', origin.itemId)
        if (await db.renewals.where('subscriptionId').equals(origin.id).and(r => r.dueDate > row.dueDate).first())
          throw new Error('后续期次已缴费，无法回退')
        const paused = origin.status === 'paused'
        await db.subscriptions.update(origin.id, { nextRenewalDate: row.dueDate,
          status: paused ? 'paused' : 'active', stoppedAt: paused ? origin.stoppedAt : undefined })
      }
    }
    if (!entries.length) return
    let count = await db.renewals.where('subscriptionId').equals(item.id).count()
    for (const entry of [...entries].sort((a, b) => a.dueDate.localeCompare(b.dueDate))) {
      const { dueDate } = entry
      if (item.endDate && dueDate > item.endDate) throw new Error('所属期次须在契约结束日期内')
      if (!validDate(dueDate) || dueDate > item.nextRenewalDate)
        throw new Error('请先处理 ' + item.nextRenewalDate + ' 这一期')
      if (await db.renewals.where('[subscriptionId+dueDate]').equals([item.id, dueDate]).first())
        throw new Error(dueDate + ' 已有缴费记录，请调整所属期次')
      if (item.totalPeriods && count >= item.totalPeriods) throw new Error('已达到总期数，请先调整契约')
      const current = dueDate === item.nextRenewalDate
      if (current && item.status !== 'active') throw new Error('请先恢复契约')
      let bill: Bill
      if (entry.bill) {
        const saved = await db.bills.get(entry.bill.id)
        if (!saved || saved.type !== 'expense' || saved.subscriptionId || saved.source === 'subscription'
          || saved.amountFen !== entry.bill.amountFen || saved.date !== entry.bill.date
          || await db.gear.where('purchaseBillIds').equals(saved.id).first() || await db.renewals.get(saved.id))
          throw new Error('账单已变更或已关联，请重新选择')
        bill = saved
      } else if (editing && previous && !entry.paidDate) {
        await db.renewals.add({ ...previous, dueDate })
        count++
        if (current) await advanceCycle(item)
        continue
      } else {
        if (!entry.paidDate || !validDate(entry.paidDate) || entry.paidDate > localDate()) throw new Error('请核对实付日期')
        checkAmount(entry.amountFen ?? 0)
        await checkCategoryRef(item.categoryId, 'expense', item.itemId)
        bill = { id: id(), source: 'manual', type: 'expense', date: entry.paidDate, amountFen: entry.amountFen!,
          categoryId: item.categoryId, itemId: item.itemId, note: item.name, createdAt: new Date().toISOString() }
        await applyDayStats([], [bill])
      }
      await invalidateEntryStats([bill.categoryId])
      await db.bills.put({ ...bill, subscriptionId: item.id, source: 'subscription' as const })
      await db.renewals.add({ id: bill.id, subscriptionId: item.id, dueDate, paidDate: bill.date,
        amountFen: bill.amountFen, originalSource: bill.source === 'subscription' ? undefined : bill.source })
      count++
      if (current) await advanceCycle(item)
    }
  })
}

async function confirmRenewal(selected: Subscription, amountFen: number, paidDate: string, allowEarly = false, entry?: BillInput, following?: string) {
  checkAmount(amountFen)
  const today = localDate()
  if (!validDate(paidDate) || paidDate > today) throw new Error('请选择今天或之前的扣款日期')
  if (!allowEarly && selected.nextRenewalDate > today) throw new Error('该周期还未到扣款日期')
  return db.transaction('rw', [...entryStores, db.subscriptions, db.bills, db.dailyStats, db.renewals, db.categories, db.images], async () => {
    await storeImage(entry?.imageId)
    const current = await db.subscriptions.get(selected.id)
    if (!current || current.status !== 'active') throw new Error('请先将契约设为使用中')
    const dueDate = selected.nextRenewalDate
    const existing = await db.renewals.where('[subscriptionId+dueDate]').equals([current.id, dueDate]).first()
    if (existing || current.nextRenewalDate !== dueDate) throw new Error('此扣款周期已处理，请关闭后查看最新日期')
    const itemId = entry ? entry.itemId : current.itemId
    const note = entry ? entry.note : current.name + (current.note ? ' · ' + current.note : '')
    await checkCategoryRef(current.categoryId, 'expense', itemId)
    const bill: Bill = {
      id: id(), subscriptionId: current.id, source: 'subscription', type: 'expense', amountFen,
      categoryId: current.categoryId, date: paidDate, itemId, imageId: entry?.imageId,
      ...(entry?.excludeBudget ? { excludeBudget: true } : {}),
      note, createdAt: new Date().toISOString(),
    }
    await db.renewals.add({ id: bill.id, subscriptionId: current.id, dueDate, paidDate, amountFen })
    await db.bills.add(bill)
    await applyDayStats([], [bill])
    await appendEntryStats(bill)
    await advanceCycle(current, following)
    return bill
  })
}

async function confirmRenewalWithUndo(selected: Subscription, amountFen: number, paidDate: string, allowEarly = false, following?: string) {
  return db.transaction('rw', [...imageStores, db.categories, db.renewals], async () => {
    const before = await db.subscriptions.get(selected.id)
    const bill = await confirmRenewal(selected, amountFen, paidDate, allowEarly, undefined, following)
    const updated = await db.subscriptions.get(selected.id)
    if (!before || !updated) throw new Error('这项契约已删除')
    const undo = await rememberBillChange('save', [], [bill], {
      type: 'renew', item: updated, dueDate: selected.nextRenewalDate,
      previousStatus: before.status,
    })
    return { bill, undo }
  })
}

function recurringAmount(row?: Budget) {
  return row?.recurringFen === undefined ? row?.amountFen ?? null : row.recurringFen
}

async function saveBudget(input: Pick<Budget, 'month' | 'categoryId' | 'amountFen'>, onlyMonth = false) {
  checkAmount(input.amountFen)
  if (!validDate(input.month + '-01')) throw new Error('请选择预算月份')
  return db.transaction('rw', db.budgets, db.categories, async () => {
    if (input.categoryId && (await db.categories.get(input.categoryId))?.type !== 'expense') {
      throw new Error('请选择支出分类')
    }
    const current = await db.budgets.where('[month+categoryId]').equals([input.month, input.categoryId]).first()
    const row: Budget = { ...input, id: current?.id ?? id() }
    if (onlyMonth) {
      row.recurringFen = recurringAmount(current)
    }
    await db.budgets.put(row)
    return row
  })
}

async function deleteBudget(budgetId: string, fromMonth?: string, onlyMonth = false) {
  return db.transaction('rw', db.budgets, async () => {
    const budget = await db.budgets.get(budgetId)
    if (!budget) throw new Error('找不到预算')
    const month = fromMonth ?? budget.month
    if (!validDate(month + '-01')) throw new Error('请选择预算月份')
    const categoryId = budget.categoryId
    const rows = await db.budgets.where('categoryId').equals(categoryId).toArray()
    const previous = rows.filter(row => row.month < month && row.recurringFen !== null)
      .sort((a, b) => b.month.localeCompare(a.month))[0]
    if (onlyMonth) {
      const current = rows.find(row => row.month === month)
      if (current && !recurringAmount(current) && !recurringAmount(previous)) {
        await db.budgets.delete(current.id)
        return
      }
      await db.budgets.put({ id: current?.id ?? id(), categoryId, month, amountFen: 0,
        recurringFen: recurringAmount(current) })
      return
    }
    await db.budgets.bulkDelete(rows.filter(row => row.month >= month).map(row => row.id))
    if (recurringAmount(previous)) {
      await db.budgets.add({ id: id(), categoryId, month, amountFen: 0 })
    }
  })
}

async function clearBookData() {
  const clearTables = [...entryStores, db.bills, db.gear, db.budgets, db.subscriptions, db.renewals, db.templates]
  await db.transaction('rw', [...clearTables, db.dailyStats, db.undo, db.images], async () => {
    await Promise.all([...clearTables, db.dailyStats, db.undo, db.images].map(table => table.clear()))
  })
}

async function saveTemplate(input: TemplateInput, existingId?: string) {
  const name = checkName(input.name)
  const { categoryId, type, note, amountFen } = input
  if (amountFen !== undefined) checkEntryAmount(amountFen)
  if (input.fixedAmount && amountFen === undefined) throw new Error('请填写一键入账金额')
  const appearance = savedIcon(input)
  return db.transaction('rw', db.templates, db.categories, async () => {
    const current = existingId ? await db.templates.get(existingId) : undefined
    if (existingId && !current) throw new Error('这个模板已删除')
    await checkCategoryRef(categoryId, type, input.itemId, current)
    const duplicate = await db.templates.filter(row => row.id !== existingId && row.name === name).first()
    if (duplicate) throw new Error('此模板名称已存在')
    const row: Template = {
      id: existingId ?? id(), name, type, categoryId, itemId: input.itemId, note, amountFen, fixedAmount: !!input.fixedAmount,
      ...appearance, pinned: current?.pinned, order: current?.order,
    }
    await db.templates.put(row)
    return row
  })
}

async function pinTemplate(templateId: string, pinned: boolean, replaceId?: string) {
  await db.transaction('rw', db.templates, async () => {
    const template = await db.templates.get(templateId)
    if (!template) throw new Error('这个模板已删除')
    if (!!template.pinned === pinned) return
    let order: number | undefined
    if (pinned) {
      const pins = await db.templates.filter(row => !!row.pinned).toArray()
      if (pins.length >= templateLimit) {
        const replaced = pins.find(row => row.id === replaceId)
        if (!replaced || pins.length > templateLimit) throw new Error('最多置顶 6 个模板，请先取消一个置顶')
        order = replaced.order
        await db.templates.update(replaced.id, { pinned: false, order: undefined })
      }
    }
    await db.templates.update(templateId, { pinned, order })
  })
}

async function moveTemplate(templateId: string, step: number) {
  await db.transaction('rw', db.templates, db.bills, async () => {
    const template = await db.templates.get(templateId)
    if (!template) return
    const [templates, usage] = await Promise.all([
      db.templates.filter(row => !!row.pinned === !!template.pinned).toArray(), readTemplateUsage(),
    ])
    const rows = orderTemplates(templates, usage)
    const index = rows.findIndex(row => row.id === templateId)
    const next = index + step
    if (index < 0 || next < 0 || next >= rows.length) return
    const moved = rows.splice(index, 1)[0]
    rows.splice(next, 0, moved)
    await db.templates.bulkPut(rows.map((row, order) => ({ ...row, order })))
  })
}

async function importBills(rows: BillImport[]) {
  if (!rows.length) throw new Error('请选择要导入的账单')
  return db.transaction('rw', [...entryStores, db.bills, db.dailyStats, db.categories], async () => {
    const [existing, categories] = await Promise.all([db.bills.toArray(), db.categories.toArray()])
    const byId = new Map(categories.map(row => [row.id, row]))
    const byName = new Set(categories.map(row => csvCategoryKey(row.type, row.name)))
    const additions = new Map<string, Category>()
    const nextOrder = {
      expense: categories.filter(row => row.type === 'expense').reduce((max, row) => Math.max(max, row.order + 1), 0),
      income: categories.filter(row => row.type === 'income').reduce((max, row) => Math.max(max, row.order + 1), 0),
    }
    const known = new Map<string, number>()
    for (const bill of existing) {
      const key = duplicateBillKey(bill, byId.get(bill.categoryId)?.name ?? bill.categoryId)
      known.set(key, (known.get(key) ?? 0) + 1)
    }
    const createdAt = new Date().toISOString()
    const bills = rows.map(({ bill, newCategory, existingCount }) => {
      const { amountFen, type, date, note } = bill
      checkAmount(amountFen)
      if (!validDate(date)) throw new Error('导入数据中存在无效日期')
      let category: Category | undefined = byId.get(bill.categoryId)
      if (newCategory !== undefined) {
        const name = checkName(newCategory)
        const key = csvCategoryKey(type, name)
        if (byName.has(key)) throw new Error('分类已变更，请更新映射')
        category = additions.get(key)
        if (!category) {
          const appearance = savedIcon({ icon: importedCategoryIcon(name, type) })
          const created: Category = { id: id(), name, type, order: nextOrder[type]++, ...appearance }
          additions.set(key, created)
          category = created
        }
      }
      if (category?.type !== type) throw new Error('部分导入分类已变更，请更新映射')
      const key = duplicateBillKey(bill, category.name)
      if ((known.get(key) ?? 0) !== existingCount) throw new Error('发现新的疑似重复账单，请检查当前导入预览')
      return { amountFen, type, categoryId: category.id, date, note, source: 'import' as const, id: id(), createdAt }
    })
    await db.categories.bulkAdd([...additions.values()])
    await db.bills.bulkAdd(bills)
    await applyDayStats([], bills)
    const affected = new Set(bills.map(row => row.categoryId))
    await buildEntryStats([...existing.filter(row => affected.has(row.categoryId)), ...bills])
    return bills.length
  })
}

async function backupFiles() {
  return db.transaction('r', [...tables, db.images], async () => {
    const data = await querySnapshot()
    const ids = [...referencedImages(data)]
    const blobs = await db.images.bulkGet(ids)
    const images = new Map<string, Blob>()
    ids.forEach((imageId, i) => {
      const blob = blobs[i]
      if (!blob) throw new Error('本地图片缺失，无法完成备份')
      images.set(imageId, blob)
    })
    return { data, images }
  })
}

async function restoreBackup(data: Snapshot, images = new Map<string, Blob>()) {
  await db.transaction('rw', [...tables, ...entryStores, db.dailyStats, db.undo, db.images], async () => {
    await Promise.all([...tables, ...entryStores, db.dailyStats, db.undo, db.images].map(table => table.clear()))
    for (const imageId of referencedImages(data)) {
      const blob = images.get(imageId)
      if (!blob) throw new Error('备份缺少图片')
      await db.images.add(blob, imageId)
    }
    for (const key of ledgerTables) {
      await db.table(key).bulkAdd(data[key])
    }
    await buildEntryStats(data.bills)
    const stats = buildDayStats(data.bills)
    if (stats.length) await db.dailyStats.bulkAdd(stats)
    await db.settings.add({ id: 'app', ...data.settings })
  })
}

async function rememberSearch(value: string) {
  const term = value.trim().slice(0, 80)
  await db.transaction('rw', db.settings, async () => {
    const settings = await ensureSettings()
    const recent = settings.recentSearches ?? []
    const searches = term ? [term, ...recent.filter(row => searchKey(row) !== searchKey(term))].slice(0, 6) : []
    await db.settings.update('app', { recentSearches: searches })
  })
}

// 页面查询在后台首次失效时退订，前台再读一次最新值。未失效的查询无需在每次解锁时重读。
const paused = Symbol('paused')
function observeView<T>(query: () => Promise<T>, next: (value: T) => void, error: (cause: unknown) => void) {
  const rows = liveQuery<T | typeof paused>(() => document.hidden ? paused : query())
  let sub: ReturnType<typeof rows.subscribe> | undefined
  function resume() {
    if (document.hidden) {
      document.addEventListener('visibilitychange', resume, { once: true })
      return
    }
    sub = rows.subscribe({
      next(value) {
        if (value !== paused && !document.hidden) return next(value)
        sub?.unsubscribe()
        resume()
      },
      error,
    })
  }
  resume()
  return {
    unsubscribe() {
      document.removeEventListener('visibilitychange', resume)
      sub?.unsubscribe()
    },
  }
}

function subscribeChanges(listener: () => void) {
  // 仅监听账单事务，覆盖其他标签页写入，不因推荐汇总本身的读写触发搜索。
  const prefix = 'idb://' + db.name + '/bills/'
  const onChange = (parts: ObservabilitySet) => {
    if (Object.keys(parts).some(key => key.startsWith(prefix))) listener()
  }
  Dexie.on.storagemutated.subscribe(onChange)
  return () => Dexie.on.storagemutated.unsubscribe(onChange)
}

export const repository = {
  observe: (next: (data: Snapshot) => void, error: (cause: unknown) => void) =>
    liveQuery(querySnapshot).subscribe({ next, error }),
  prepare: () => db.open(),
  // 汇总和契约还驱动桌面小组件与系统通知，保存后立即离开也要完成同步。
  observeLedger: (next: (data: LedgerData) => void, error: (cause: unknown) => void, homeDate?: string) =>
    liveQuery(() => queryLedger(homeDate)).subscribe({ next, error }),
  observeLinks: (next: (data: LinkedData) => void, error: (cause: unknown) => void, full = true) =>
    liveQuery(() => queryLinks(full)).subscribe({ next, error }),
  observeBillsInRange: (start: string, end: string, next: (bills: Bill[]) => void, error: (cause: unknown) => void) =>
    observeView(() => readBillsInRange(start, end), next, error),
  observeBillsByCategory: (categoryId: string, start: string, end: string, next: (bills: Bill[]) => void, error: (cause: unknown) => void) =>
    observeView(() => readBillsByCategory(categoryId, start, end), next, error),
  observeBillsByIds: (ids: readonly string[], next: (bills: Bill[]) => void, error: (cause: unknown) => void) =>
    observeView(() => readBillsByIds(ids), next, error),
  observeLatestCategoryDate: (categoryId: string, today: string, next: (date?: string) => void) =>
    observeView(async () => {
      const last = await db.bills.where('[categoryId+date]').between([categoryId, ''], [categoryId, today], true, true).last()
      return last?.date
    }, next, () => next()),
  observeTemplateUsage: (next: (usage: TemplateUsage) => void, error: (cause: unknown) => void) =>
    observeView(readTemplateUsage, next, error),
  observeUndo: (next: (change: BillUndoInfo | undefined) => void, error: (cause: unknown) => void) =>
    observeView(readBillUndo, next, error),
  readBillsInRange, readBillsByAmount, readBillsByCategory, readBillsByCategories, readBillsByIds, readTemplateUsage, readCategoryNoteSummary, readAmountSummary, countItemBills, scanBillsReverse,
  subscribeChanges,
  readSnapshot, backupFiles, restoreBackup, rememberSearch, clearBookData,
  importBills, saveSuggestionsEnabled, saveReminder, dismissReminder, setQuickAmount,
  saveMonthlyReminder, setMonthlyReminderEnabled, deleteMonthlyReminder, markMonthlyReminderHandled,
  saveTemplate, pinTemplate, moveTemplate, deleteTemplate: (templateId: string) => db.templates.delete(templateId),
  saveBudget, deleteBudget,
  saveBillWithUndo, saveLinkedEntry, deleteBills, changeBillCategory, updateBillNotes, undoBillChange,
  saveGear, deleteGear, saveGearCategories,
  saveBill: async (input: BillInput, existing?: Bill, templateId?: string) => (await saveBillWithUndo(input, existing, templateId)).bill,
  deleteBill: async (billId: string) => (await deleteBills([billId], false))?.count ?? 0,
  saveCategory, moveCategory, deleteCategory,
  managePayments, saveSubscription, deleteSubscription, updateSubscription, skipRenewal, confirmRenewal, confirmRenewalWithUndo,
}
