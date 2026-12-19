import { budgetsForMonth } from './budgets'
import { referencedImages } from './image'
import Dexie, { liveQuery } from 'dexie'
import type { Table } from 'dexie'
import { ICON_LIBRARY, categoryIconFallback, iconCatalog, iconKeys, isBrandIcon, isIconColor, isRecordIcon } from './icon-catalog'
import type { IconAppearance } from './icon-catalog'
import { billFingerprint } from './bill-undo'
import type { BillUndoInfo, BillUndoRecord } from './bill-undo'
import { csvCategoryKey, duplicateBillKey } from './csv'
import type { BillImport } from './csv'
import { gearBillCategory, gearKindForCategory, specialGearKinds } from './gear'
import { entryAmountLimit, maxEntryAmountFen, orderTemplates, templateLimit, type EntryLink } from './quick-entry'
import { remainingPeriods, subscriptionAppearance } from './subscriptions'
import { defaultReminder, dueReminderDate, pendingMonth, validReminderTime } from './reminders'
import type {
  Account, Bill, Book, BillInput, BillType, Budget, Category, GearCategory, GearInput, GearItem, MonthlyReminder, Renewal, ReminderSettings, Snapshot, Subscription, SubscriptionInput, Tag, Template, TemplateInput, Transfer, TransferInput, Workspace, WorkspaceBackup,
} from './model'
import { validPeriod, MAIN_BOOK_ID, MAIN_BOOK_NAME, defaultAccounts, defaultCategories, defaultGearCategories, gearStatuses, tagsFromBills, upgradeAccount } from './model'
import { defaultHome, isHomePreferences } from './home-preferences'
import type { HomePreferences } from './home-preferences'
import { searchKey } from './global-search'
import type { SearchBill } from './global-search'
import { localDate, MAX_AMOUNT, nextRenewal, shiftMonth, validDate } from './format'

interface SettingsRow {
  id: 'app'
  activeBookId: string
  defaultBookId?: string
  recentSearches?: string[]
}
interface BookRow extends Book {
  defaultAccountId: string
  suggestionsEnabled?: boolean
  quickAmountsFen?: number[]
  reminder?: ReminderSettings
  gearCategories?: GearCategory[]
  home?: HomePreferences
}
type Stored<T> = T & { bookId: string }

const legacyLedgerTables = ['bills', 'categories', 'accounts', 'subscriptions', 'renewals', 'transfers', 'budgets', 'tags', 'templates'] as const
const ledgerTables = [...legacyLedgerTables, 'gear'] as const

class ZenpaDatabase extends Dexie {
  declare images: Table<Blob, string>
  declare tags: Table<Stored<Tag>, string>
  declare templates: Table<Stored<Template>, string>
  declare budgets: Table<Stored<Budget>, string>
  declare transfers: Table<Stored<Transfer>, string>
  declare bills: Table<Stored<Bill>, string>
  declare gear: Table<Stored<GearItem>, string>
  declare categories: Table<Stored<Category>, string>
  declare accounts: Table<Stored<Account>, string>
  declare subscriptions: Table<Stored<Subscription>, string>
  declare renewals: Table<Stored<Renewal>, string>
  declare books: Table<BookRow, string>
  declare billUndo: Table<BillUndoRecord, string>
  declare settings: Table<SettingsRow, 'app'>

  constructor() {
    super('zenpa', { cache: 'immutable' })
    this.version(1).stores({
      bills: 'id, date, categoryId, accountId',
      categories: 'id, type',
      accounts: 'id',
      subscriptions: 'id, categoryId, accountId',
      renewals: 'id, &[subscriptionId+dueDate], subscriptionId',
      settings: 'id',
    })
    this.version(2).stores({
      transfers: 'id, date, fromAccountId, toAccountId',
    }).upgrade(async transaction => {
      await transaction.table('accounts').toCollection().modify(account => Object.assign(account, upgradeAccount(account)))
    })
    this.version(3).stores({ budgets: 'id, &[month+categoryId], categoryId' })
    this.version(4).stores({
      bills: 'id, date, categoryId, accountId, *tagIds',
      tags: 'id', templates: 'id, categoryId, accountId',
    }).upgrade(async transaction => {
      const bills = await transaction.table<Bill>('bills').toArray()
      await transaction.table('tags').bulkAdd(tagsFromBills(bills))
    })
    this.version(5).stores({
      books: 'id',
      bills: 'id, bookId, categoryId, accountId, *tagIds',
      categories: 'id, bookId',
      accounts: 'id, bookId',
      subscriptions: 'id, bookId, categoryId, accountId',
      renewals: 'id, bookId, &[subscriptionId+dueDate], subscriptionId',
      transfers: 'id, bookId, fromAccountId, toAccountId',
      budgets: 'id, bookId, &[bookId+month+categoryId], categoryId',
      tags: 'id, bookId',
      templates: 'id, bookId, categoryId, accountId',
    }).upgrade(async transaction => {
      const settings = await transaction.table<{ id: string; defaultAccountId: string }>('settings').get('app')
      if (!settings) throw new Error('找不到旧账本的默认账户设置')
      await Promise.all(legacyLedgerTables.map(name => transaction.table(name).toCollection().modify({ bookId: MAIN_BOOK_ID })))
      await transaction.table('books').add({ id: MAIN_BOOK_ID, name: MAIN_BOOK_NAME, defaultAccountId: settings.defaultAccountId })
      await transaction.table('settings').put({ id: 'app', activeBookId: MAIN_BOOK_ID })
    })
    this.version(6).stores({ billUndo: 'bookId' })
    this.version(7).stores({ gear: 'id, bookId, kind, status' })
    this.version(8).stores({
      images: '',
      bills: 'id, bookId, categoryId, accountId, *tagIds, imageId',
      gear: 'id, bookId, kind, status, imageId',
      subscriptions: 'id, bookId, categoryId, accountId, imageId',
    })
    this.on('populate', transaction => {
      void transaction.table('categories').bulkAdd(defaultCategories.map(row => ({ ...row, bookId: MAIN_BOOK_ID })))
      void transaction.table('accounts').bulkAdd(defaultAccounts.map(row => ({ ...row, bookId: MAIN_BOOK_ID })))
      void transaction.table('books').add({ id: MAIN_BOOK_ID, name: MAIN_BOOK_NAME, defaultAccountId: defaultAccounts[0].id })
      void transaction.table('settings').add({ id: 'app', activeBookId: MAIN_BOOK_ID })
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

// 在写事务结束前核对所有账本和撤销快照。仅清空账本时扫描全部图片键。
async function removeUnused(candidates: string[]) {
  if (!candidates.length) return
  const ids = new Set(candidates)
  for (const change of await db.billUndo.toArray()) {
    for (const id of undoImages(change)) ids.delete(id)
  }
  for (const table of [db.bills, db.gear, db.subscriptions]) {
    if (!ids.size) return
    const used = await table.where('imageId').anyOf([...ids]).uniqueKeys()
    for (const id of used) ids.delete(String(id))
  }
  if (ids.size) await db.images.bulkDelete([...ids])
}

const imageStores = [db.images, db.bills, db.gear, db.subscriptions, db.billUndo]
const id = () => {
  const bytes = crypto.getRandomValues(new Uint8Array(16))
  return Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('')
}
const tables = [...ledgerTables.map(name => db[name]), db.books, db.settings]

function withoutBook<T>({ bookId: _bookId, ...row }: Stored<T>): T {
  return row as T
}

async function readWorkspace(): Promise<Workspace> {
  return db.transaction('r', db.books, db.settings, async () => {
    const [books, settings] = await Promise.all([db.books.toArray(), db.settings.get('app')])
    if (!settings || !books.some(row => row.id === settings.activeBookId)) throw new Error('找不到当前账本')
    books.sort((a, b) => a.name.localeCompare(b.name, 'zh-CN'))
    return { activeBookId: settings.activeBookId, defaultBookId: settings.defaultBookId, recentSearches: settings.recentSearches ?? [], books: books.map(({ id, name, icon, iconLibrary, color }) => ({ id, name, icon, iconLibrary, color })) }
  })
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
  for (const id of iconKeys) {
    if (isBrandIcon(id)) continue
    const [label,,, keywords] = iconCatalog[id]
    for (const token of [label, ...keywords.split(/\s+/)]) {
      const word = searchKey(token)
      const score = query === word ? 100 + word.length : query.includes(word) ? word.length
        : query.length >= 2 && word.includes(query) ? query.length - .5 : 0
      if (score > best) { best = score; icon = id }
    }
  }
  return icon
}

export function repositoryForBook(bookId: string) {
  const scoped = <T,>(row: T): Stored<T> => ({ ...row, bookId })
  const inBook = <T,>(table: Table<Stored<T>, string>) => table.where('bookId').equals(bookId)
  async function owned<T>(table: Table<Stored<T>, string>, key: string) {
    const row = await table.get(key)
    return row?.bookId === bookId ? row : undefined
  }
  const deleteOwned = <T,>(table: Table<Stored<T>, string>, key: string) =>
    db.transaction('rw', table, async () => { if (await owned(table, key)) await table.delete(key) })

  // 实时查询复用 Dexie 的只读结果，只有来源变化时才重新整理对应列表。
  function rowsFor<T>(table: Table<Stored<T>, string>, compare?: (a: T, b: T) => number) {
    let previous: Stored<T>[] | undefined
    let rows: T[]
    return async () => {
      const source = await inBook(table).toArray()
      if (source !== previous) {
        rows = source.map(withoutBook)
        if (compare) rows.sort(compare)
        previous = source
      }
      return rows
    }
  }
  const byName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name, 'zh-CN')
  const readBills = rowsFor(db.bills)
  const readCategories = rowsFor(db.categories, (a, b) => a.order - b.order || byName(a, b))
  const readAccounts = rowsFor(db.accounts, byName)
  const readSubscriptions = rowsFor(db.subscriptions)
  const readRenewals = rowsFor(db.renewals)
  const readTransfers = rowsFor(db.transfers)
  const readBudgets = rowsFor(db.budgets)
  const readTags = rowsFor(db.tags, byName)
  const readTemplates = rowsFor(db.templates, byName)
  const readGear = rowsFor(db.gear)

  async function querySnapshot(): Promise<Snapshot> {
    const [bills, categories, accounts, subscriptions, renewals, book, transfers, budgets, tags, templates, gear] = await Promise.all([
      readBills(), readCategories(), readAccounts(), readSubscriptions(), readRenewals(), db.books.get(bookId),
      readTransfers(), readBudgets(), readTags(), readTemplates(), readGear(),
    ])
    if (!book) throw new Error('找不到当前账本')
    return {
      bills, categories, accounts, subscriptions, renewals, transfers, budgets, tags, templates, gear,
      settings: {
        defaultAccountId: book.defaultAccountId,
        suggestionsEnabled: book.suggestionsEnabled ?? true,
        quickAmountsFen: book.quickAmountsFen ?? [],
        reminder: book.reminder ?? defaultReminder,
        gearCategories: book.gearCategories ?? defaultGearCategories,
        home: book.home ?? defaultHome,
      },
    }
  }

  // 导出和主动读取仍使用同一个只读事务。
  const readSnapshot = () => db.transaction('r', tables, querySnapshot)

  async function checkReferences(categoryId: string, accountId: string, type: BillType, existingAccountId?: string,
    itemId?: string, original?: { categoryId: string; itemId?: string }) {
    const [category, account] = await Promise.all([owned(db.categories, categoryId), owned(db.accounts, accountId)])
    if (!category || category.type !== type) throw new Error('请选择对应的分类')
    if (category.disabled && categoryId !== original?.categoryId) throw new Error('分类已停用，请重新选择')
    if (itemId !== undefined) {
      const project = category.items?.find(row => row.id === itemId)
      if (!project || (project.disabled && (categoryId !== original?.categoryId || itemId !== original.itemId))) {
        throw new Error('请选择当前分类的启用项目')
      }
    }
    if (!account) throw new Error('请选择有效的账户')
    if (account.disabled && accountId !== existingAccountId) throw new Error('请选择启用中的账户')
  }

  async function readBillUndo(): Promise<BillUndoInfo | undefined> {
    const record = await db.billUndo.get(bookId)
    if (record) return { id: record.id, kind: record.kind, count: record.count }
  }

  async function rememberBillChange(kind: BillUndoInfo['kind'], before: Bill[], after: Bill[], link?: BillUndoRecord['link']) {
    const change = { id: id(), kind, count: Math.max(before.length, after.length) }
    const previous = await db.billUndo.get(bookId)
    await db.billUndo.put({ ...change, bookId, before, after, link })
    await removeUnused(undoImages(previous))
    return change
  }

  async function checkGearDates(item: GearItem) {
    if (item.purchaseDate > localDate() || (item.endDate && item.endDate > localDate())) throw new Error('请选择今天或之前的日期')
    if (item.endDate && item.endDate < item.purchaseDate) throw new Error('结束日期须在购入当天或之后')
    if (item.parentId) {
      const parent = await owned(db.gear, item.parentId)
      if (!parent || (parent.endDate && (item.endDate ?? item.purchaseDate) > parent.endDate)) throw new Error('请核对整机结束日期')
    }
    const end = item.endDate
    if (end && item.kind === 'computer' && await inBook(db.gear).filter(part =>
      part.parentId === item.id && (part.endDate ?? part.purchaseDate) > end).first()) throw new Error('结束日期早于配件记录')
  }

  async function deleteBills(ids: string[], strict = true) {
    return db.transaction('rw', imageStores, async () => {
      const unique = [...new Set(ids)]
      const records = await db.bills.bulkGet(unique)
      const rows = records.filter((row): row is Stored<Bill> => row?.bookId === bookId)
      if (strict && rows.length !== unique.length) throw new Error('部分账单已变更，请重新选择')
      if (!rows.length) return
      const removed = new Set(rows.map(row => row.id))
      const linked = await inBook(db.gear).filter(item => !!(item.soldBillId && removed.has(item.soldBillId))
        || !!item.purchaseBillIds?.some(id => removed.has(id))).toArray()
      const items = linked.map(row => {
        const before = withoutBook(row)
        const ids = before.purchaseBillIds?.filter(id => !removed.has(id))
        const after = { ...before, purchaseBillIds: ids?.length ? ids : undefined,
          soldBillId: removed.has(before.soldBillId ?? '') ? undefined : before.soldBillId }
        return { before, after }
      })
      for (const { after } of items) await db.gear.put(scoped(after))
      await db.bills.bulkDelete([...removed])
      return rememberBillChange('delete', rows.map(withoutBook), [], items.length ? { type: 'gearSync', items } : undefined)
    })
  }

  async function changeBillCategory(ids: string[], categoryId: string) {
    return db.transaction('rw', [...imageStores, db.categories], async () => {
      const unique = [...new Set(ids)]
      if (!unique.length) return
      const category = await owned(db.categories, categoryId)
      const records = await db.bills.bulkGet(unique)
      if (!category || category.disabled || records.some(row => row?.bookId !== bookId || row.type !== category.type)) {
        throw new Error('请选择相同收支类型的账单和分类')
      }
      const rows = records.filter((row): row is Stored<Bill> => !!row && row.categoryId !== categoryId)
      if (!rows.length) return
      const updated = rows.map(row => ({ ...row, categoryId, itemId: undefined }))
      await db.bills.bulkPut(updated)
      return rememberBillChange('category', rows.map(withoutBook), updated.map(withoutBook))
    })
  }

  async function updateBillNotes(ids: string[], note: string) {
    const trimmed = note.trim().slice(0, 200)
    return db.transaction('rw', imageStores, async () => {
      const unique = [...new Set(ids)]
      if (!unique.length) return
      const records = await db.bills.bulkGet(unique)
      const rows = records.filter((row): row is Stored<Bill> => row?.bookId === bookId && row.note !== trimmed)
      if (!rows.length) return
      const updated = rows.map(row => ({ ...row, note: trimmed }))
      await db.bills.bulkPut(updated)
      return rememberBillChange('note', rows.map(withoutBook), updated.map(withoutBook))
    })
  }

  async function undoBillChange(token: string) {
    return db.transaction('rw', [...imageStores, db.accounts, db.categories, db.renewals, db.tags, db.books], async () => {
      const change = await db.billUndo.get(bookId)
      if (!change || change.id !== token) throw new Error('这项操作已无法撤销')
      const after = new Map(change.after.map(row => [row.id, row]))
      const before = new Map(change.before.map(row => [row.id, row]))
      const ids = [...new Set([...before.keys(), ...after.keys()])]
      const records = await db.bills.bulkGet(ids)
      if (records.some((row, index) => (row && row.bookId !== bookId)
        || billFingerprint(row) !== billFingerprint(after.get(ids[index])))) {
        throw new Error('这些账单已发生变化，无法撤销')
      }
      const tagIds = [...new Set(change.before.flatMap(row => row.tagIds ?? []))]
      const categories = [...new Set(change.before.map(row => row.categoryId))]
      const accounts = [...new Set(change.before.map(row => row.accountId))]
      const references = await Promise.all([db.tags.bulkGet(tagIds), db.categories.bulkGet(categories), db.accounts.bulkGet(accounts)])
      if (references.some(rows => rows.some(row => row?.bookId !== bookId))) {
        throw new Error('账单关联的账户、分类或标签已移除，无法撤销')
      }
      if (change.before.some(bill => bill.itemId && !references[1].find(row => row?.id === bill.categoryId)?.items?.some(item => item.id === bill.itemId))) {
        throw new Error('原项目已删除，无法撤销')
      }
      const link = change.link
      if (link?.type === 'purchase' || link?.type === 'sale') {
        const current = await owned(db.gear, link.item.id)
        if (!current || JSON.stringify(withoutBook(current)) !== JSON.stringify(link.item)) {
          throw new Error('装备已变更，无法撤销')
        }
        if (link.type === 'purchase') {
          if (await inBook(db.gear).filter(row => row.parentId === current.id).first()) throw new Error('装备已添加配件，无法撤销')
          await db.gear.delete(current.id)
        } else {
          await db.gear.update(current.id, { status: 'using', endDate: undefined, soldFen: undefined, soldBillId: undefined })
        }
      } else if (link?.type === 'gearSync') {
        for (const { before, after } of link.items) {
          const current = await owned(db.gear, after.id)
          if (!current || JSON.stringify(withoutBook(current)) !== JSON.stringify(after)) throw new Error('装备已变更，无法撤销')
          await checkGearDates(before)
          await db.gear.put(scoped(before))
        }
      } else if (link?.type === 'renew' || link?.type === 'subscribe') {
        const current = await owned(db.subscriptions, link.item.id)
        if (!current || JSON.stringify(withoutBook(current)) !== JSON.stringify(link.item)) {
          throw new Error('契约已变更，无法撤销')
        }
        const renewal = await owned(db.renewals, change.after[0].id)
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
          ...(link.previousAccountId ? { accountId: link.previousAccountId } : {}),
        })
      } else if (link?.type === 'schedule') {
        await updateMonthlyReminders(rows => rows.map(row => row.id === link.id && row.handledMonth === link.month
          ? { ...row, handledMonth: link.previous } : row))
      }
      await db.bills.bulkDelete(ids.filter(id => !before.has(id)))
      await db.bills.bulkPut(change.before.map(scoped))
      for (const row of change.before) {
        if (row.source === 'subscription') {
          if ((await owned(db.renewals, row.id))?.subscriptionId !== row.subscriptionId) throw new Error('缴费关联已变更，无法撤销')
          await db.renewals.update(row.id, { amountFen: row.amountFen, paidDate: row.date })
        }
      }
      await db.billUndo.delete(bookId)
      await removeUnused(undoImages(change))
      return change.kind
    })
  }

  async function saveBillWithUndo(input: BillInput, existing?: Bill, templateId?: string, monthlyReminder?: { id: string; month: string }) {
    const { amountFen, type, categoryId, accountId, date, note } = input
    if (templateId || monthlyReminder) checkEntryAmount(amountFen)
    else checkAmount(amountFen)
    if (!validDate(date) || date > localDate()) throw new Error('请选择今天或之前的账单日期')

    const stores = [...imageStores, db.categories, db.accounts, db.renewals, db.tags, db.templates,
      ...(monthlyReminder ? [db.books] : [])]
    return db.transaction('rw', stores, async () => {
      await storeImage(input.imageId)
      const fields: BillInput = { itemId: input.itemId, amountFen, type, categoryId, accountId, date, note }
      if (input.imageId) fields.imageId = input.imageId
      if (input.excludeBudget) fields.excludeBudget = true
      if (input.tagIds !== undefined) {
        const tagIds = [...new Set(input.tagIds)]
        if ((await db.tags.bulkGet(tagIds)).some(row => row?.bookId !== bookId)) throw new Error('部分标签已删除，请重新选择')
        fields.tagIds = tagIds
      }
      if (!existing) {
        await checkReferences(categoryId, accountId, type, undefined, input.itemId)
        let link: BillUndoRecord['link']
        if (monthlyReminder) {
          const book = await db.books.get(bookId)
          const schedule = book?.reminder?.schedules?.find(row => row.id === monthlyReminder.id)
          if (!schedule?.enabled || schedule.categoryId !== categoryId || !await markMonthlyReminderHandled(monthlyReminder.id, monthlyReminder.month)) {
            throw new Error('这项提醒已处理或已变更')
          }
          link = { type: 'schedule', ...monthlyReminder, previous: schedule.handledMonth }
        }
        const bill: Bill = { ...fields, id: id(), source: 'manual', createdAt: new Date().toISOString() }
        if (templateId && await owned(db.templates, templateId)) bill.templateId = templateId
        await db.bills.add(scoped(bill))
        const undo = await rememberBillChange('save', [], [bill], link)
        return { bill, undo }
      }
      const current = await owned(db.bills, existing.id)
      if (!current) throw new Error('这笔账单已删除')
      if (billFingerprint(current) !== billFingerprint(existing)) throw new Error('账单已在其他页面修改，请重新打开后编辑')
      await checkReferences(categoryId, accountId, type, current.accountId, input.itemId, current)
      if (current.source === 'subscription') {
        if (type !== 'expense') throw new Error('契约扣款使用支出分类')
        if (await owned(db.renewals, current.id)) await db.renewals.update(current.id, { amountFen, paidDate: date })
      }
      const updated = { ...withoutBook(current), ...fields }
      if (Object.hasOwn(input, 'imageId') && !input.imageId) delete updated.imageId
      if (Object.hasOwn(input, 'excludeBudget') && !input.excludeBudget) delete updated.excludeBudget
      await db.bills.put(scoped(updated))
      // 若账单关联了装备买入/出售，同步更新对应金额与日期。
      const linkedGear = await inBook(db.gear).filter(row => row.purchaseBillIds?.includes(current.id) === true || row.soldBillId === current.id).toArray()
      if (!linkedGear.length && amountFen !== current.amountFen) checkEntryAmount(amountFen)
      const syncedGear = []
      for (const row of linkedGear) {
        const sale = row.soldBillId === current.id
        if (type !== (sale ? 'income' : 'expense')) throw new Error('请先在装备详情解除关联，再更改收支方向')
        if ((!sale && row.kind === 'vehicle') || (current.amountFen === amountFen && current.date === date)) continue
        const before = withoutBook(row)
        const after = sale ? { ...before, soldFen: amountFen, endDate: date } : { ...before, priceFen: amountFen, purchaseDate: date }
        await checkGearDates(after)
        await db.gear.put(scoped(after))
        syncedGear.push({ before, after })
      }
      const undo = await rememberBillChange('save', [withoutBook(current)], [updated],
        syncedGear.length ? { type: 'gearSync', items: syncedGear } : undefined)
      return { bill: updated, undo }
    })
  }

  async function saveLinkedEntry(input: BillInput, link: EntryLink) {
    if (link.type === 'schedule') {
      return saveBillWithUndo(input, undefined, undefined, { id: link.schedule.id, month: input.date.slice(0, 7) })
    }
    const { date, amountFen, categoryId, accountId } = input
    if (date > localDate()) throw new Error('请选择今天或之前的日期')
    if (input.type !== (link.type === 'sale' ? 'income' : 'expense')) throw new Error('请选择对应的收支分类')
    const stores = [...imageStores, db.categories, db.accounts, db.renewals, db.books, db.tags, db.templates]
    return db.transaction('rw', stores, async () => {
      if (link.type === 'renew' || link.type === 'subscribe') {
        const subscription = link.type === 'renew' ? link.subscription : await saveSubscription({
          name: link.name, ...subscriptionAppearance(link.name), status: 'active', amountMinor: amountFen,
          currency: 'CNY', period: link.period, categoryId, itemId: input.itemId, accountId, startedAt: date, nextRenewalDate: date,
          trialEndDate: '', lastUsedDate: '', reminderDays: 3, note: '',
        })
        const bill = await confirmRenewal(subscription, amountFen, date, true, input)
        const updated = await owned(db.subscriptions, subscription.id)
        if (!updated || updated.categoryId !== categoryId) throw new Error('契约分类已变更，请重新选择')
        const undo = await rememberBillChange('save', [], [bill], {
          type: link.type, item: withoutBook(updated), dueDate: subscription.nextRenewalDate,
          ...(link.type === 'renew' ? { previousStatus: subscription.status, previousAccountId: subscription.accountId } : {}),
        })
        return { bill, undo }
      }
      const result = await saveBillWithUndo(input)
      let item: GearItem
      if (link.type === 'purchase') {
        item = await saveGear({ ...link.gear, priceFen: amountFen, purchaseDate: date }, { billId: result.bill.id })
      } else {
        const current = await owned(db.gear, link.gear.id)
        if (!current || current.status !== 'using' || current.soldBillId) throw new Error('装备已变更，请重新选择')
        item = await saveGear({ ...withoutBook(current), status: 'sold', soldFen: amountFen, endDate: date }, { existingId: current.id })
        item.soldBillId = result.bill.id
        await db.gear.update(item.id, { soldBillId: item.soldBillId })
      }
      await db.billUndo.update(bookId, { link: { type: link.type, item } })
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
    await db.transaction('rw', db.books, db.gear, async () => {
      const ids = new Set(gearCategories.map(row => row.id))
      const book = await db.books.get(bookId)
      if (!book) throw new Error('找不到当前账本')
      const removed = (book.gearCategories ?? defaultGearCategories).filter(row => !ids.has(row.id))
      if (removed.some(row => specialGearKinds.has(row.id))) throw new Error('请保留装备专用分类')
      if (transferTo) {
        if (removed.length !== 1 || !ids.has(transferTo)) throw new Error('请重新选择转入分类')
        await inBook(db.gear).filter(row => row.kind === removed[0].id).modify({ kind: transferTo })
      } else if (removed.length && await inBook(db.gear).filter(row => !ids.has(row.kind)).first()) {
        throw new Error('请选择装备转入的分类')
      }
      await db.books.update(bookId, { gearCategories })
    })
  }

  async function deleteGear(gearId: string) {
    await db.transaction('rw', imageStores, async () => {
      const current = await owned(db.gear, gearId)
      if (!current) return
      await inBook(db.gear).filter(row => row.parentId === gearId).modify(part => {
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
    return db.transaction('rw', [...imageStores, db.books, db.categories, db.accounts, db.renewals, db.tags, db.templates], async () => {
      const book = await db.books.get(bookId)
      if (!book) throw new Error('找不到当前账本')
      if (!(book.gearCategories ?? defaultGearCategories).some(row => row.id === kind)) throw new Error('请选择装备分类')
      const { defaultAccountId } = book
      const current = options.existingId ? await owned(db.gear, options.existingId) : undefined
      if (options.existingId && !current) throw new Error('这件装备已删除')
      const parts = current ? await inBook(db.gear).filter(row => row.parentId === current.id).toArray() : []
      if (parentId) {
        const parent = await owned(db.gear, parentId)
        if (!parent || parent.kind !== 'computer' || kind !== 'hardware' || parent.parentId || parent.id === current?.id || parts.length) {
          throw new Error('请选择独立装备')
        }
        if (parent.status !== 'using' && (current?.parentId !== parentId || !endDate)) {
          throw new Error('请核对整机结束日期')
        }
      }
      if (kind !== 'vehicle' && (current?.purchaseBillIds?.length ?? 0) > 1) throw new Error('多笔购车账单已关联，请保留车辆分类')
      if (parts.length && kind !== 'computer') throw new Error('请先移出配件')
      const categories = await inBook(db.categories).toArray()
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
          const ids = item.purchaseBillIds?.filter(id => id !== options.unlinkId)
          item.purchaseBillIds = ids?.length ? ids : undefined
        }
      }
      if (current && item.purchaseBillIds?.length && kind !== 'vehicle' &&
        (priceFen !== current.priceFen || purchaseDate !== current.purchaseDate)) throw new Error('请在购入账单修改金额和日期')
      if (current && item.soldBillId && (soldFen !== current.soldFen || endDate !== current.endDate)) {
        throw new Error('请在出售账单修改金额和日期')
      }
      if (options.billId) {
        const bill = await owned(db.bills, options.billId)
        if (!bill || bill.subscriptionId) throw new Error('请重新选择账单')
        if (await inBook(db.gear).filter(row => !!row.purchaseBillIds?.includes(bill.id) || row.soldBillId === bill.id).first()) {
          throw new Error('这笔账单已关联装备')
        }
        if (bill.type === 'income') {
          if (status !== 'sold' || item.soldBillId || !current) throw new Error('请选择出售收入')
          item.soldBillId = bill.id
          item.soldFen = bill.amountFen
          item.endDate = bill.date
        } else {
          if (item.purchaseBillIds?.length || !gearKindForCategory(categories.find(row => row.id === bill.categoryId), bookId)) {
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
          : gearBillCategory(categories, bookId, kind, type)
        if (!category) throw new Error(type === 'income' ? '请选择收入分类' : '请选择支出分类')
        const { bill } = await saveBillWithUndo({
          type, amountFen, date, categoryId: category.id, accountId: defaultAccountId,
          itemId: type === 'expense' && kind === 'vehicle' ? category.items?.find(row => row.id === 'vehicle-purchase' && !row.disabled)?.id : undefined,
          note: type === 'expense' ? title : title + '回血',
        })
        return bill.id
      }

      if (options.syncPurchase && !item.purchaseBillIds?.length) {
        item.purchaseBillIds = [await recordGearBill('expense', priceFen, purchaseDate)]
      }
      const replacement = options.replace
      if (replacement) {
        const old = await owned(db.gear, replacement.id)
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
      if (options.syncSale && status === 'sold' && endDate && (!item.soldBillId || !await owned(db.bills, item.soldBillId))) {
        item.soldBillId = await recordGearBill('income', soldFen ?? 0, endDate)
      }
      await storeImage(item.imageId)
      await db.gear.put(scoped(item))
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
    return db.transaction('rw', [db.categories, db.books, db.bills, db.templates, db.subscriptions], async () => {
      const book = await db.books.get(bookId)
      if (!book) throw new Error('找不到当前账本')
      const siblings = await inBook(db.categories).filter(row => row.type === input.type).toArray()
      if (siblings.some(row => row.id !== existingId && row.name === name)) throw new Error('此名称已存在')
      if (existingId) {
        const current = siblings.find(row => row.id === existingId)
        if (!current) throw new Error('这个分类已删除')
        if (input.disabled && !siblings.some(row => row.id !== current.id && !row.disabled)) {
          throw new Error('收入和支出各需保留一个启用中的分类')
        }
        if (input.disabled && book.reminder?.schedules?.some(row => row.enabled && row.categoryId === current.id)) {
          throw new Error('请先关闭或更换使用该分类的固定提醒')
        }
        const projects = items ?? current.items ?? []
        const removed = current.items?.filter(row => !projects.some(next => next.id === row.id)) ?? []
        for (const source of removed) {
          const target = transfers.get(source.id)
          if (target && !projects.some(row => row.id === target && !row.disabled)) throw new Error('请重新选择转入项目')
          const references: Table<Stored<Bill | Template | Subscription>, string>[] = [db.bills, db.templates, db.subscriptions]
          for (const table of references) {
            const linked = table.where('categoryId').equals(current.id).filter(row => row.itemId === source.id)
            if (target) await linked.modify({ itemId: target })
            else if (await linked.first()) throw new Error('账单、契约或模板仍在使用该项目')
          }
        }
        const disabled = new Set(projects.filter(row => row.disabled).map(row => row.id))
        if ((input.disabled || disabled.size) && await db.subscriptions.where('categoryId').equals(current.id)
          .filter(row => row.status === 'active' && (!!input.disabled || disabled.has(row.itemId ?? ''))).first()) {
          throw new Error('请先暂停契约或更换契约使用的分类和项目')
        }
        await db.categories.update(current.id, { name, ...appearance, disabled: input.disabled, items: items ?? current.items })
        return current.id
      } else {
        const order = siblings.reduce((max, row) => Math.max(max, row.order), -1) + 1
        return db.categories.add(scoped({ ...input, items, ...appearance, id: id(), name, order }))
      }
    })
  }

  async function moveCategory(category: Category, step: number) {
    await db.transaction('rw', db.categories, async () => {
      const rows = await inBook(db.categories).filter(row => row.type === category.type).toArray()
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
    await db.transaction('rw', [db.categories, db.bills, db.subscriptions, db.budgets, db.templates, db.books], async () => {
      const current = await owned(db.categories, category.id)
      if (!current) return
      const [billCount, subscriptionCount, typeCount, budgets, templateCount, book] = await Promise.all([
        db.bills.where('categoryId').equals(category.id).count(),
        db.subscriptions.where('categoryId').equals(category.id).count(),
        inBook(db.categories).filter(row => row.type === current.type && !row.disabled).count(),
        db.budgets.where('categoryId').equals(category.id).toArray(),
        db.templates.where('categoryId').equals(category.id).count(),
        db.books.get(bookId),
      ])
      if (billCount || subscriptionCount) throw new Error('请先将使用此分类的账单和契约改为其他分类')
      if (templateCount) throw new Error('请先修改使用此分类的模板')
      const active = budgets.find(row => row.amountFen > 0)
      // 单月覆盖可能暂时遮住持续预算，逐一检查各变更的下一月。
      const month = active?.month ?? budgets.filter(row => row.month < '9999-12')
        .map(row => shiftMonth(row.month, 1)).find(key => budgetsForMonth(budgets, key).length)
      if (month) throw new Error('请先删除 ' + month + ' 的分类预算')
      if (book?.reminder?.schedules?.some(row => row.categoryId === category.id)) throw new Error('请先修改使用此分类的固定收支提醒')
      if (!current.disabled && typeCount <= 1) throw new Error('收入和支出各需保留一个启用中的分类')
      await db.budgets.bulkDelete(budgets.map(row => row.id))
      await db.categories.delete(category.id)
    })
  }

  async function saveAccount(input: Omit<Account, 'id'>, existingId?: string) {
    const name = checkName(input.name)
    if (!Number.isSafeInteger(input.initialBalanceFen) || Math.abs(input.initialBalanceFen) > MAX_AMOUNT) {
      throw new Error('请输入有效的初始余额')
    }
    if (input.type === 'credit' && input.creditLimitFen !== undefined
      && (!Number.isSafeInteger(input.creditLimitFen) || input.creditLimitFen < 0 || input.creditLimitFen > MAX_AMOUNT)) {
      throw new Error('请输入有效的信用额度')
    }
    return db.transaction('rw', db.accounts, db.books, db.subscriptions, async () => {
      if (!await db.books.get(bookId)) throw new Error('找不到当前账本')
      const rows = await inBook(db.accounts).toArray()
      if (rows.some(row => row.id !== existingId && row.name === name)) throw new Error('此账户名称已存在')
      if (existingId && !rows.some(row => row.id === existingId)) throw new Error('这个账户已删除')
      if (input.disabled) {
        const remaining = rows.filter(row => row.id !== existingId && !row.disabled)
        if (!remaining.length) throw new Error('请保留至少一个启用中的账户')
        const fallbackAccountId = remaining[0].id
        if (existingId) {
          await db.subscriptions.where('accountId').equals(existingId).and(row => row.bookId === bookId)
            .modify({ accountId: fallbackAccountId })
        }
        const settings = await db.books.get(bookId)
        if (settings?.defaultAccountId === existingId) await db.books.update(bookId, { defaultAccountId: fallbackAccountId })
      }
      const account = { ...input, ...savedIcon(input), icon: input.icon, id: existingId ?? id(), name }
      if (account.type !== 'credit') delete account.creditLimitFen
      await db.accounts.put(scoped(account))
      return account
    })
  }

  async function deleteAccount(account: Account) {
    await db.transaction('rw', [db.accounts, db.bills, db.subscriptions, db.books, db.transfers, db.templates], async () => {
      if (!await owned(db.accounts, account.id)) return
      const [billCount, subscriptionCount, rows, settings, outgoing, incoming, templateCount] = await Promise.all([
        db.bills.where('accountId').equals(account.id).count(),
        db.subscriptions.where('accountId').equals(account.id).count(),
        inBook(db.accounts).toArray(), db.books.get(bookId),
        db.transfers.where('fromAccountId').equals(account.id).count(),
        db.transfers.where('toAccountId').equals(account.id).count(),
        db.templates.where('accountId').equals(account.id).count(),
      ])
      if (templateCount) throw new Error('请先修改使用此账户的模板')
      if (billCount || subscriptionCount || outgoing || incoming) throw new Error('此账户已有交易或契约，可通过停用保留历史')
      if (settings?.reminder?.schedules?.some(row => row.accountId === account.id)) throw new Error('请先修改使用此账户的固定收支提醒')
      const remaining = rows.filter(row => row.id !== account.id && !row.disabled)
      if (!remaining.length) throw new Error('请保留至少一个账户')
      await db.accounts.delete(account.id)
      if (settings?.defaultAccountId === account.id) {
        await db.books.update(bookId, { defaultAccountId: remaining[0].id })
      }
    })
  }

  async function saveHome(changes: Partial<HomePreferences>) {
    await db.transaction('rw', db.books, async () => {
      const book = await db.books.get(bookId)
      if (!book) throw new Error('找不到当前账本')
      const home = { ...(book.home ?? defaultHome), ...changes }
      if (!isHomePreferences(home)) throw new Error('首页设置有误，请重试')
      await db.books.update(bookId, { home })
    })
  }

  async function saveDefaultAccount(accountId: string) {
    await db.transaction('rw', db.accounts, db.books, async () => {
      const account = await owned(db.accounts, accountId)
      if (!account || account.disabled) throw new Error('请选择启用中的账户')
      await db.books.update(bookId, { defaultAccountId: accountId })
    })
  }

  async function saveSuggestionsEnabled(enabled: boolean) {
    if (!await db.books.update(bookId, { suggestionsEnabled: enabled })) throw new Error('找不到当前账本')
  }

  async function setQuickAmount(amountFen: number, enabled: boolean) {
    checkAmount(amountFen)
    await db.transaction('rw', db.books, async () => {
      const book = await db.books.get(bookId)
      if (!book) throw new Error('找不到当前账本')
      const amounts = new Set(book.quickAmountsFen)
      if (enabled) amounts.add(amountFen)
      else amounts.delete(amountFen)
      await db.books.update(bookId, { quickAmountsFen: [...amounts] })
    })
  }

  async function saveReminder(changes: { enabled?: boolean; time?: string }) {
    if (changes.time !== undefined && !validReminderTime(changes.time)) throw new Error('请选择有效的提醒时间')
    await db.transaction('rw', db.books, async () => {
      const book = await db.books.get(bookId)
      if (!book) throw new Error('找不到当前账本')
      const current = book.reminder ?? defaultReminder
      const reminder = {
        ...current,
        time: changes.time ?? current.time,
        enabledSince: changes.enabled === undefined ? current.enabledSince
          : changes.enabled ? current.enabledSince ?? localDate() : null,
      }
      await db.books.update(bookId, { reminder })
    })
  }

  async function dismissReminder(today: string, daily: boolean, missed: boolean) {
    await db.transaction('rw', db.books, async () => {
      const book = await db.books.get(bookId)
      if (!book?.reminder?.enabledSince || today !== localDate()) return
      const reminder = { ...book.reminder }
      if (daily) reminder.dailyDismissedOn = today
      if (missed) reminder.missedDismissedOn = today
      await db.books.update(bookId, { reminder })
    })
  }

  function updateMonthlyReminders(change: (rows: MonthlyReminder[]) => MonthlyReminder[]) {
    return db.transaction('rw', db.books, async () => {
      const book = await db.books.get(bookId)
      if (!book) throw new Error('找不到当前账本')
      const reminder = book.reminder ?? defaultReminder
      const current = reminder.schedules ?? []
      const schedules = change(current)
      if (schedules === current) return false
      await db.books.update(bookId, { reminder: { ...reminder, schedules } })
      return true
    })
  }

  async function saveMonthlyReminder(input: Omit<MonthlyReminder, 'id' | 'handledMonth'>, existingId?: string) {
    const { dayOfMonth, type, categoryId, accountId, amountFen, enabled } = input
    const title = checkName(input.title)
    if (input.startMonth !== undefined && !validDate(input.startMonth + '-01')) throw new Error('请选择有效的提醒月份')
    if (input.time !== undefined && !validReminderTime(input.time)) throw new Error('请选择有效的提醒时间')
    if (!Number.isInteger(dayOfMonth) || dayOfMonth < 1 || dayOfMonth > 31) throw new Error('请选择每月提醒日期')
    if (amountFen !== undefined) checkEntryAmount(amountFen)
    const note = input.note?.trim() || undefined

    return db.transaction('rw', [db.books, db.categories, db.accounts], async () => {
      if (accountId !== undefined) await checkReferences(categoryId, accountId, type)
      else {
        const category = await owned(db.categories, categoryId)
        if (category?.type !== type || category.disabled) throw new Error('请选择启用中的分类')
      }
      return updateMonthlyReminders(rows => {
        const current = rows.find(row => row.id === existingId)
        if (existingId && !current) throw new Error('这项提醒已删除')
        const schedule = { id: current?.id ?? id(), startMonth: current ? current.startMonth : input.startMonth ?? localDate().slice(0, 7), title, dayOfMonth, time: input.time, type, categoryId, accountId, amountFen, note,
          enabled: current?.enabled ?? enabled, handledMonth: current?.handledMonth }
        return current ? rows.map(row => row.id === current.id ? schedule : row) : [...rows, schedule]
      })
    })
  }

  function setMonthlyReminderEnabled(reminderId: string, enabled: boolean) {
    return db.transaction('rw', db.books, db.categories, async () => {
      if (enabled) {
        const row = (await db.books.get(bookId))?.reminder?.schedules?.find(item => item.id === reminderId)
        if (!row || (await owned(db.categories, row.categoryId))?.disabled) throw new Error('请先为提醒更换已停用的分类')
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

    return db.transaction('rw', [...imageStores, db.categories, db.accounts, db.renewals], async () => {
      const current = existing && await owned(db.subscriptions, existing.id)
      if (existing && !current) throw new Error('这项契约已删除')
      await checkReferences(input.categoryId, input.accountId, 'expense', input.status === 'active' ? undefined : current?.accountId, input.itemId, input.status === 'active' ? undefined : current)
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
      await db.subscriptions.put(scoped(item))
      if (current?.imageId && current.imageId !== item.imageId) await removeUnused([current.imageId])
      return item
    })
  }

  async function deleteSubscription(item: Subscription) {
    await db.transaction('rw', [...imageStores, db.renewals], async () => {
      const current = await owned(db.subscriptions, item.id)
      if (!current) return
      for (const row of await db.renewals.where('subscriptionId').equals(item.id).toArray()) {
        await db.bills.update(row.id, { source: row.originalSource ?? 'manual', subscriptionId: undefined })
        await db.renewals.delete(row.id)
      }
      await db.subscriptions.delete(item.id)
      if (current.imageId) await removeUnused([current.imageId])
    })
  }

  async function updateSubscription(id: string, changes: Partial<Pick<Subscription, 'status' | 'lastUsedDate' | 'nextRenewalDate'>>) {
    await db.transaction('rw', db.subscriptions, db.accounts, db.books, db.renewals, db.categories, async () => {
      const current = await owned(db.subscriptions, id)
      if (!current) throw new Error('这项契约已删除')
      const next: Partial<Subscription> = { ...changes }
      if (changes.status) next.stoppedAt = changes.status === 'active' ? undefined : localDate()
      if (changes.nextRenewalDate !== undefined) {
        if (!validDate(changes.nextRenewalDate) || changes.status !== 'active'
          || await db.renewals.where('subscriptionId').equals(id).and(r => r.dueDate >= changes.nextRenewalDate!).first())
          throw new Error('下次日期须晚于已缴期次')
      }
      if ('status' in changes && changes.status === 'active') {
        const account = await owned(db.accounts, current.accountId)
        if (!account || account.disabled) {
          const [book, activeAccounts] = await Promise.all([
            db.books.get(bookId),
            inBook(db.accounts).filter(row => !row.disabled).toArray(),
          ])
          const fallback = activeAccounts.find(row => row.id === book?.defaultAccountId) ?? activeAccounts[0]
          if (!fallback) throw new Error('请保留至少一个启用中的账户')
          next.accountId = fallback.id
        }
        await checkReferences(current.categoryId, next.accountId ?? current.accountId, 'expense', undefined, current.itemId)
        await checkTerm({ ...current, ...next })
      }
      await db.subscriptions.update(id, next)
    })
  }

  async function advanceCycle(item: Subscription, accountId = item.accountId,
    nextRenewalDate = nextRenewal(item.nextRenewalDate, item.period, item.renewalDay)) {
    if (!validDate(nextRenewalDate) || nextRenewalDate <= item.nextRenewalDate) throw new Error('下次日期须晚于本期')
    const paid = item.totalPeriods ? await db.renewals.where('subscriptionId').equals(item.id).count() : 0
    const finished = !remainingPeriods({ ...item, nextRenewalDate }, paid)
    await db.subscriptions.update(item.id, {
      nextRenewalDate, accountId, ...(finished ? { status: 'cancelled' as const, stoppedAt: localDate() } : {}),
    })
  }

  async function skipRenewal(selected: Subscription) {
    await db.transaction('rw', db.subscriptions, db.renewals, async () => {
      const item = await owned(db.subscriptions, selected.id)
      if (!item || item.status !== 'active' || item.nextRenewalDate !== selected.nextRenewalDate) {
        throw new Error('契约已更新，请重新查看')
      }
      await advanceCycle(item)
    })
  }

  // Reassignments and batches commit together, including both affected schedules.
  async function managePayments(target: Subscription, entries: {
    dueDate: string; bill?: Bill; amountFen?: number; paidDate?: string
  }[], previous?: Renewal, restore = false, deletePaymentBill = false) {
    return db.transaction('rw', [...imageStores, db.renewals, db.categories, db.accounts], async () => {
      const item = await owned(db.subscriptions, target.id)
      if (!item || item.nextRenewalDate !== target.nextRenewalDate || item.status !== target.status) throw new Error('契约已更新，请重新选择')
      const editing = previous?.subscriptionId === item.id
      // An earlier payment predates the outstanding schedule. Count it in the history, not against future instalments.
      const historical = entries.filter(entry => entry.dueDate < item.nextRenewalDate).length
      const addedHistory = historical - Number(editing && entries.length > 0)
      if (item.totalPeriods && addedHistory) {
        item.totalPeriods += addedHistory
        if (item.totalPeriods > 600) throw new Error('缴费记录和剩余期数合计最多 600 期')
        if (item.totalPeriods < 1) throw new Error('请先调整剩余期数')
        await db.subscriptions.update(item.id, { totalPeriods: item.totalPeriods })
      }
      if (previous) {
        const row = await owned(db.renewals, previous.id)
        const origin = await owned(db.subscriptions, previous.subscriptionId)
        if (!origin || !row || row.subscriptionId !== previous.subscriptionId || row.dueDate !== previous.dueDate
          || row.paidDate !== previous.paidDate || row.amountFen !== previous.amountFen) throw new Error('缴费记录已变更')
        const oldBill = await owned(db.bills, row.id)
        if (oldBill && deletePaymentBill && !entries.length) {
          await db.bills.delete(row.id)
          if (oldBill.imageId) await removeUnused([oldBill.imageId])
        } else if (oldBill) await db.bills.update(row.id, { source: row.originalSource ?? 'manual', subscriptionId: undefined })
        await db.renewals.delete(row.id)
        if (!restore && (!editing || !entries.length) && origin.totalPeriods && origin.totalPeriods > 1) {
          await db.subscriptions.update(origin.id, { totalPeriods: origin.totalPeriods - 1 })
        }
        if (restore && (!editing || !entries.length)) {
          if (origin.endDate && row.dueDate > origin.endDate) throw new Error('该期已超过契约结束日期')
          if (origin.status === 'cancelled') await checkReferences(origin.categoryId, origin.accountId, 'expense', undefined, origin.itemId)
          if (await db.renewals.where('subscriptionId').equals(origin.id).and(r => r.dueDate > row.dueDate).first())
            throw new Error('后续期次已缴费，无法回退')
          const paused = origin.status === 'paused'
          await db.subscriptions.update(origin.id, { nextRenewalDate: row.dueDate,
            status: paused ? 'paused' : 'active', stoppedAt: paused ? origin.stoppedAt : undefined })
        }
      }
      if (!entries.length) return
      const gear = entries.some(entry => entry.bill) ? await inBook(db.gear).toArray() : []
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
          const saved = await owned(db.bills, entry.bill.id)
          if (!saved || saved.type !== 'expense' || saved.subscriptionId || saved.source === 'subscription'
            || saved.amountFen !== entry.bill.amountFen || saved.date !== entry.bill.date
            || gear.some(g => g.purchaseBillIds?.includes(saved.id)) || await owned(db.renewals, saved.id))
            throw new Error('账单已变更或已关联，请重新选择')
          bill = withoutBook(saved)
        } else if (editing && previous && !entry.paidDate) {
          await db.renewals.add(scoped({ ...previous, dueDate }))
          count++
          if (current) await advanceCycle(item)
          continue
        } else {
          if (!entry.paidDate || !validDate(entry.paidDate) || entry.paidDate > localDate()) throw new Error('请核对实付日期')
          checkAmount(entry.amountFen ?? 0)
          await checkReferences(item.categoryId, item.accountId, 'expense', undefined, item.itemId)
          bill = { id: id(), source: 'manual', type: 'expense', date: entry.paidDate, amountFen: entry.amountFen!,
            accountId: item.accountId, categoryId: item.categoryId, itemId: item.itemId, note: item.name, createdAt: new Date().toISOString() }
        }
        await db.bills.put(scoped({ ...bill, subscriptionId: item.id, source: 'subscription' as const }))
        await db.renewals.add(scoped({ id: bill.id, subscriptionId: item.id, dueDate, paidDate: bill.date,
          amountFen: bill.amountFen, originalSource: bill.source === 'subscription' ? undefined : bill.source }))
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
    return db.transaction('rw', [db.subscriptions, db.bills, db.renewals, db.categories, db.accounts, db.books, db.images], async () => {
      await storeImage(entry?.imageId)
      const current = await owned(db.subscriptions, selected.id)
      if (!current || current.status !== 'active') throw new Error('请先将契约设为使用中')
      const dueDate = selected.nextRenewalDate
      const existing = await db.renewals.where('[subscriptionId+dueDate]').equals([current.id, dueDate]).first()
      if (existing || current.nextRenewalDate !== dueDate) throw new Error('此扣款周期已处理，请关闭后查看最新日期')
      let accountId = entry?.accountId ?? current.accountId
      const targetAccount = await owned(db.accounts, accountId)
      if (!targetAccount || targetAccount.disabled) {
        const [book, activeAccounts] = await Promise.all([
          db.books.get(bookId),
          inBook(db.accounts).filter(row => !row.disabled).toArray(),
        ])
        accountId = (activeAccounts.find(row => row.id === book?.defaultAccountId) ?? activeAccounts[0])?.id ?? accountId
      }
      const itemId = entry ? entry.itemId : current.itemId
      const note = entry ? entry.note : current.name + (current.note ? ' · ' + current.note : '')
      await checkReferences(current.categoryId, accountId, 'expense', undefined, itemId)
      const bill: Bill = {
        id: id(), subscriptionId: current.id, source: 'subscription', type: 'expense', amountFen,
        categoryId: current.categoryId, accountId, date: paidDate, itemId, imageId: entry?.imageId,
        ...(entry?.excludeBudget ? { excludeBudget: true } : {}),
        note, createdAt: new Date().toISOString(),
      }
      await db.renewals.add(scoped({ id: bill.id, subscriptionId: current.id, dueDate, paidDate, amountFen }))
      await db.bills.add(scoped(bill))
      await advanceCycle(current, accountId, following)
      return bill
    })
  }

  async function confirmRenewalWithUndo(selected: Subscription, amountFen: number, paidDate: string, allowEarly = false, following?: string) {
    return db.transaction('rw', [...imageStores, db.categories, db.accounts, db.renewals, db.books], async () => {
      const before = await owned(db.subscriptions, selected.id)
      const bill = await confirmRenewal(selected, amountFen, paidDate, allowEarly, undefined, following)
      const updated = await owned(db.subscriptions, selected.id)
      if (!before || !updated) throw new Error('这项契约已删除')
      const undo = await rememberBillChange('save', [], [bill], {
        type: 'renew', item: withoutBook(updated), dueDate: selected.nextRenewalDate,
        previousStatus: before.status, previousAccountId: before.accountId,
      })
      return { bill, undo }
    })
  }

  async function saveTransfer(input: TransferInput, existingId?: string) {
    checkAmount(input.amountFen)
    if (!validDate(input.date)) throw new Error('请选择有效的转账日期')
    if (input.fromAccountId === input.toAccountId) throw new Error('转出和转入账户须不同')
    return db.transaction('rw', db.transfers, db.accounts, async () => {
      const [from, to, existing] = await Promise.all([
        owned(db.accounts, input.fromAccountId), owned(db.accounts, input.toAccountId),
        existingId ? owned(db.transfers, existingId) : undefined,
      ])
      if (existingId && !existing) throw new Error('这笔转账已删除')
      if (!from || !to || (from.disabled && from.id !== existing?.fromAccountId)
        || (to.disabled && to.id !== existing?.toAccountId)) throw new Error('请选择启用中的转出和转入账户')
      const transfer = { ...input, id: existing?.id ?? id(), createdAt: existing?.createdAt ?? new Date().toISOString() }
      await db.transfers.put(scoped(transfer))
      return transfer
    })
  }

  function recurringAmount(row?: Budget) {
    return row?.recurringFen === undefined ? row?.amountFen ?? null : row.recurringFen
  }

  async function saveBudget(input: Pick<Budget, 'month' | 'categoryId' | 'amountFen'>, onlyMonth = false) {
    checkAmount(input.amountFen)
    if (!validDate(input.month + '-01')) throw new Error('请选择预算月份')
    return db.transaction('rw', db.budgets, db.categories, db.books, async () => {
      if (!await db.books.get(bookId)) throw new Error('找不到当前账本')
      if (input.categoryId && (await owned(db.categories, input.categoryId))?.type !== 'expense') {
        throw new Error('请选择支出分类')
      }
      const current = await db.budgets.where('[bookId+month+categoryId]').equals([bookId, input.month, input.categoryId]).first()
      const row: Budget = { ...input, id: current?.id ?? id() }
      if (onlyMonth) {
        row.recurringFen = recurringAmount(current)
      }
      await db.budgets.put(scoped(row))
      return row
    })
  }

  async function deleteBudget(budgetId: string, fromMonth?: string, onlyMonth = false) {
    return db.transaction('rw', db.budgets, async () => {
      const budget = await owned(db.budgets, budgetId)
      if (!budget) throw new Error('找不到预算')
      const month = fromMonth ?? budget.month
      if (!validDate(month + '-01')) throw new Error('请选择预算月份')
      const categoryId = budget.categoryId
      const rows = await inBook(db.budgets).filter(row => row.categoryId === categoryId).toArray()
      const previous = rows.filter(row => row.month < month && row.recurringFen !== null)
        .sort((a, b) => b.month.localeCompare(a.month))[0]
      if (onlyMonth) {
        const current = rows.find(row => row.month === month)
        if (current && !recurringAmount(current) && !recurringAmount(previous)) {
          await db.budgets.delete(current.id)
          return
        }
        await db.budgets.put(scoped<Budget>({ id: current?.id ?? id(), categoryId, month, amountFen: 0,
          recurringFen: recurringAmount(current) }))
        return
      }
      await db.budgets.bulkDelete(rows.filter(row => row.month >= month).map(row => row.id))
      if (recurringAmount(previous)) {
        await db.budgets.add(scoped<Budget>({ id: id(), categoryId, month, amountFen: 0 }))
      }
    })
  }

  async function clearBookData() {
    const clearTables = [db.bills, db.gear, db.transfers, db.budgets, db.subscriptions, db.renewals, db.tags, db.templates]
    await db.transaction('rw', [...clearTables, db.billUndo, db.images], async () => {
      await Promise.all(clearTables.map(table => table.where('bookId').equals(bookId).delete()))
      await db.billUndo.delete(bookId)
      await removeUnused(await db.images.toCollection().primaryKeys())
    })
  }

  async function saveTag(value: string, tagId?: string) {
    const name = checkName(value)
    return db.transaction('rw', db.tags, db.books, async () => {
      if (!await db.books.get(bookId)) throw new Error('找不到当前账本')
      if (tagId && !await owned(db.tags, tagId)) throw new Error('这个标签已删除')
      const duplicate = await inBook(db.tags).filter(row => row.id !== tagId && row.name === name).first()
      if (duplicate) throw new Error('此标签已存在')
      const tag = { id: tagId ?? id(), name }
      await db.tags.put(scoped(tag))
      return tag
    })
  }

  async function deleteTag(tagId: string) {
    await db.transaction('rw', db.tags, db.bills, db.templates, async () => {
      if (!await owned(db.tags, tagId)) return
      await db.bills.where('tagIds').equals(tagId).and(row => row.bookId === bookId).modify(row => {
        row.tagIds = row.tagIds?.filter(id => id !== tagId)
      })
      await inBook(db.templates).and(row => row.tagIds?.includes(tagId) ?? false).modify(row => {
        row.tagIds = row.tagIds?.filter(id => id !== tagId)
      })
      await db.tags.delete(tagId)
    })
  }

  async function saveTemplate(input: TemplateInput, existingId?: string) {
    const name = checkName(input.name)
    const { accountId, categoryId, type, note, amountFen } = input
    if (amountFen !== undefined) checkEntryAmount(amountFen)
    if (input.fixedAmount && amountFen === undefined) throw new Error('请填写一键入账金额')
    const appearance = savedIcon(input)
    return db.transaction('rw', db.templates, db.accounts, db.categories, db.tags, async () => {
      const current = existingId ? await owned(db.templates, existingId) : undefined
      if (existingId && !current) throw new Error('这个模板已删除')
      await checkReferences(categoryId, accountId, type, current?.accountId, input.itemId, current)
      const tagIds = [...new Set(input.tagIds ?? current?.tagIds)]
      if ((await db.tags.bulkGet(tagIds)).some(row => row?.bookId !== bookId)) throw new Error('部分标签已删除，请重新选择')
      const duplicate = await inBook(db.templates).filter(row => row.id !== existingId && row.name === name).first()
      if (duplicate) throw new Error('此模板名称已存在')
      const row: Template = {
        id: existingId ?? id(), name, type, categoryId, itemId: input.itemId, accountId, note, amountFen, fixedAmount: !!input.fixedAmount,
        ...appearance, tagIds, pinned: current?.pinned, order: current?.order,
      }
      await db.templates.put(scoped(row))
      return row
    })
  }

  async function pinTemplate(templateId: string, pinned: boolean, replaceId?: string) {
    await db.transaction('rw', db.templates, async () => {
      const template = await owned(db.templates, templateId)
      if (!template) throw new Error('这个模板已删除')
      if (!!template.pinned === pinned) return
      let order: number | undefined
      if (pinned) {
        const pins = await inBook(db.templates).filter(row => !!row.pinned).toArray()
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
      const template = await owned(db.templates, templateId)
      if (!template) return
      const [templates, bills] = await Promise.all([
        inBook(db.templates).filter(row => !!row.pinned === !!template.pinned).toArray(), inBook(db.bills).toArray(),
      ])
      const rows = orderTemplates(templates, bills)
      const index = rows.findIndex(row => row.id === templateId)
      const next = index + step
      if (index < 0 || next < 0 || next >= rows.length) return
      const moved = rows.splice(index, 1)[0]
      rows.splice(next, 0, moved)
      await db.templates.bulkPut(rows.map((row, order) => scoped({ ...row, order })))
    })
  }

  async function importBills(rows: BillImport[]) {
    if (!rows.length) throw new Error('请选择要导入的账单')
    return db.transaction('rw', db.bills, db.categories, db.accounts, async () => {
      const [existing, categories, accounts] = await Promise.all([
        inBook(db.bills).toArray(), inBook(db.categories).toArray(), inBook(db.accounts).toArray(),
      ])
      const byId = new Map(categories.map(row => [row.id, row]))
      const byName = new Set(categories.map(row => csvCategoryKey(row.type, row.name)))
      const additions = new Map<string, Stored<Category>>()
      const nextOrder = {
        expense: categories.filter(row => row.type === 'expense').reduce((max, row) => Math.max(max, row.order + 1), 0),
        income: categories.filter(row => row.type === 'income').reduce((max, row) => Math.max(max, row.order + 1), 0),
      }
      const known = new Map<string, number>()
      for (const bill of existing) {
        const key = duplicateBillKey(bill, byId.get(bill.categoryId)?.name ?? bill.categoryId)
        known.set(key, (known.get(key) ?? 0) + 1)
      }
      const activeAccounts = new Set(accounts.filter(row => !row.disabled).map(row => row.id))
      const createdAt = new Date().toISOString()
      const bills = rows.map(({ bill, newCategory, existingCount }) => {
        const { amountFen, type, accountId, date, note } = bill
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
            const created = scoped<Category>({ id: id(), name, type, order: nextOrder[type]++, ...appearance })
            additions.set(key, created)
            category = created
          }
        }
        if (!activeAccounts.has(accountId) || category?.type !== type) throw new Error('部分导入账户或分类已变更，请更新映射')
        const key = duplicateBillKey(bill, category.name)
        if ((known.get(key) ?? 0) !== existingCount) throw new Error('发现新的疑似重复账单，请检查当前导入预览')
        return scoped<Bill>({ amountFen, type, categoryId: category.id, accountId, date, note, source: 'import', id: id(), createdAt })
      })
      await db.categories.bulkAdd([...additions.values()])
      await db.bills.bulkAdd(bills)
      return bills.length
    })
  }

  return {
    observe: (next: (data: Snapshot) => void, error: (cause: unknown) => void) =>
      liveQuery(querySnapshot).subscribe({ next, error }),
    importBills, saveSuggestionsEnabled, saveReminder, dismissReminder, setQuickAmount,
    saveMonthlyReminder, setMonthlyReminderEnabled, deleteMonthlyReminder, markMonthlyReminderHandled,
    saveTag, deleteTag, saveTemplate, pinTemplate, moveTemplate, deleteTemplate: (templateId: string) => deleteOwned(db.templates, templateId),
    saveBudget, deleteBudget,
    saveTransfer, deleteTransfer: (transferId: string) => deleteOwned(db.transfers, transferId),
    observeUndo: (next: (change: BillUndoInfo | undefined) => void, error: (cause: unknown) => void) =>
      liveQuery(readBillUndo).subscribe({ next, error }),
    readSnapshot, saveBillWithUndo, saveLinkedEntry, deleteBills, changeBillCategory, updateBillNotes, undoBillChange,
    clearBookData,
    saveGear, deleteGear, saveGearCategories,
    saveBill: async (input: BillInput, existing?: Bill, templateId?: string) => (await saveBillWithUndo(input, existing, templateId)).bill,
    deleteBill: async (billId: string) => (await deleteBills([billId], false))?.count ?? 0,
    saveCategory, moveCategory, deleteCategory, saveAccount, deleteAccount, saveDefaultAccount, saveHome,
    managePayments, saveSubscription, deleteSubscription, updateSubscription, skipRenewal, confirmRenewal, confirmRenewalWithUndo,
  }
}

async function saveBook(value: string, existingId?: string, appearance?: IconAppearance) {
  const name = checkName(value)
  return db.transaction('rw', db.books, db.accounts, db.categories, db.settings, async () => {
    const existing = existingId ? await db.books.get(existingId) : undefined
    if (existingId && !existing) throw new Error('这个账本已移除')
    const duplicate = await db.books.filter(row => row.id !== existingId && row.name === name).first()
    if (duplicate) throw new Error('此账本名称已存在')
    if (existing) {
      const update = { name, ...(appearance && savedIcon(appearance)) }
      await db.books.update(existing.id, update)
      return { id: existing.id, icon: existing.icon, color: existing.color, iconLibrary: existing.iconLibrary, ...update }
    }
    const bookId = id()
    const accounts = defaultAccounts.map(row => ({ ...row, id: bookId + '-' + row.id, bookId }))
    const categories = defaultCategories.map(row => ({ ...row, id: bookId + '-' + row.id, bookId }))
    await db.accounts.bulkAdd(accounts)
    await db.categories.bulkAdd(categories)
    const book = { id: bookId, name, ...(appearance && savedIcon(appearance)) }
    await db.books.add({ ...book, defaultAccountId: accounts[0].id })
    await db.settings.update('app', { activeBookId: bookId })
    return book
  })
}

async function switchBook(bookId: string) {
  await db.transaction('rw', db.books, db.settings, async () => {
    if (!await db.books.get(bookId)) throw new Error('找不到这个账本')
    await db.settings.update('app', { activeBookId: bookId })
  })
}

async function createWorkspaceBackup(): Promise<WorkspaceBackup> {
  return db.transaction('r', tables, async () => {
    const workspace = await readWorkspace()
    const books = await Promise.all(workspace.books.map(async book => ({
      ...book, data: await repositoryForBook(book.id).readSnapshot(),
    })))
    return { activeBookId: workspace.activeBookId, defaultBookId: workspace.defaultBookId, books }
  })
}

async function backupFiles(existing = new Set<string>()) {
  return db.transaction('r', [...tables, db.images], async () => {
    const data = await createWorkspaceBackup()
    const ids = [...referencedImages(data)].filter(id => !existing.has(id))
    const blobs = await db.images.bulkGet(ids)
    const images = new Map<string, Blob>()
    ids.forEach((id, i) => {
      const blob = blobs[i]
      if (!blob) throw new Error('本地图片缺失，无法完成备份')
      images.set(id, blob)
    })
    return { data, images }
  })
}

async function restoreWorkspace(data: WorkspaceBackup, images = new Map<string, Blob>()) {
  await db.transaction('rw', [...tables, db.billUndo, db.images], async () => {
    await Promise.all([...tables, db.billUndo, db.images].map(table => table.clear()))
    for (const id of referencedImages(data)) {
      const blob = images.get(id)
      if (!blob) throw new Error('备份缺少图片')
      await db.images.add(blob, id)
    }
    for (const { id: bookId, data: snapshot, ...book } of data.books) {
      for (const key of ledgerTables) {
        const store = db.table(key)
        await store.bulkAdd(snapshot[key].map(row => ({ ...row, bookId })))
      }
      await db.books.add({ id: bookId, ...book, ...snapshot.settings })
    }
    await db.settings.add({ id: 'app', activeBookId: data.activeBookId, defaultBookId: data.defaultBookId })
  })
}

async function rememberSearch(value: string) {
  const term = value.trim().slice(0, 80)
  await db.transaction('rw', db.settings, async () => {
    const settings = await db.settings.get('app')
    const recent = settings?.recentSearches ?? []
    const searches = term ? [term, ...recent.filter(row => searchKey(row) !== searchKey(term))].slice(0, 6) : []
    await db.settings.update('app', { recentSearches: searches })
  })
}

async function readSearch(): Promise<SearchBill[]> {
  return db.transaction('r', [db.books, db.bills, db.categories, db.accounts, db.tags], async () => {
    const [books, bills, categories, accounts, tags] = await Promise.all([
      db.books.toArray(), db.bills.toArray(), db.categories.toArray(), db.accounts.toArray(), db.tags.toArray(),
    ])
    const byBook = new Map(books.map(({ id, name }): [string, Book] => [id, { id, name }]))
    const byCategory = new Map(categories.map(row => [row.id, row]))
    const byAccount = new Map(accounts.map(row => [row.id, row]))
    const byTag = new Map(tags.map(row => [row.id, row]))
    bills.sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt))
    return bills.flatMap(row => {
      const book = byBook.get(row.bookId)
      if (!book) return []
      return [{
        bill: withoutBook(row), book, category: byCategory.get(row.categoryId), account: byAccount.get(row.accountId),
        tags: (row.tagIds ?? []).flatMap(id => { const tag = byTag.get(id); return tag ? [tag] : [] }),
      }]
    })
  })
}

async function setDefaultBook(bookId?: string) {
  await db.transaction('rw', db.books, db.settings, async () => {
    if (bookId && !await db.books.get(bookId)) throw new Error('找不到这个账本')
    await db.settings.update('app', { defaultBookId: bookId })
  })
}

async function activateDefaultBook() {
  await db.transaction('rw', db.books, db.settings, async () => {
    const settings = await db.settings.get('app')
    const bookId = settings?.defaultBookId
    if (bookId && bookId !== settings.activeBookId && await db.books.get(bookId)) {
      await db.settings.update('app', { activeBookId: bookId })
    }
  })
}

export const workspaceRepository = {
  readWorkspace, createWorkspaceBackup, backupFiles, restoreWorkspace, saveBook, switchBook, rememberSearch, setDefaultBook, activateDefaultBook,
  observeSearch: (next: (rows: SearchBill[]) => void, error: (cause: unknown) => void) =>
    liveQuery(readSearch).subscribe({ next, error }),
  observe: (next: (data: Workspace) => void, error: (cause: unknown) => void) =>
    liveQuery(readWorkspace).subscribe({ next, error }),
}
