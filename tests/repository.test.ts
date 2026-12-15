import Dexie from 'dexie'
import { createZip, readZip } from '../src/data/archive'
import { imageHash } from '../src/data/image'
import { assetPositions, assetTrend } from '../src/data/assets'
import { accountBalances, creditPosition } from '../src/data/balances'
import { initialMapping, parseCsv, reviewCsvBatch } from '../src/data/csv'
import { budgetUsage, monthlySpending } from '../src/data/budgets'
import { calendarMonth } from '../src/data/calendar'
import { emptyFilters, queryBills } from '../src/data/bill-query'
import { createBackup, createCsv, readBackup } from '../src/data/backup'
import { summarize } from '../src/data/format'
import { MAIN_BOOK_ID } from '../src/data/model'
import { imageRepository, repositoryForBook, workspaceRepository } from '../src/data/repository'

const repository = repositoryForBook(MAIN_BOOK_ID)

function equal(actual: unknown, expected: unknown) {
  if (actual !== expected) throw new Error('预期 ' + String(expected) + '，实际 ' + String(actual))
}

async function rejects(run: () => Promise<unknown>, message: string) {
  try { await run() }
  catch (cause) {
    if (String(cause).includes(message)) return
    throw cause
  }
  throw new Error('操作应该失败，预期错误 ' + message)
}

const date = '2025-03-01'
const legacyBill = {
  id: 'old-bill', type: 'expense', categoryId: 'old-food', accountId: 'wechat', amountFen: 100,
  date, note: '旧数据', source: 'manual', createdAt: '2025-03-01T08:00:00.000Z',
}
async function createLegacyDatabase() {
  const old = new Dexie('zenpa')
  old.version(1).stores({
    bills: 'id, date, categoryId, accountId', categories: 'id, type', accounts: 'id',
    subscriptions: 'id, categoryId, accountId', renewals: 'id, &[subscriptionId+dueDate], subscriptionId', settings: 'id',
  })
  await old.open()
  const accounts = [
    { id: 'wechat', type: 'wallet', name: '微信', initialBalanceFen: 8000 },
    { id: 'cash', type: 'cash', name: '现金', initialBalanceFen: 500 },
  ]
  const categories = [
    { id: 'old-food', name: '餐饮', type: 'expense', icon: 'utensils', order: 0 },
    { id: 'old-pay', name: '工资', type: 'income', icon: 'gift', order: 0 },
  ]
  await old.table('accounts').bulkAdd(accounts)
  await old.table('categories').bulkAdd(categories)
  await old.table('bills').add(legacyBill)
  await old.table('settings').add({ id: 'app', defaultAccountId: 'wechat' })
  old.close()
  return JSON.stringify({
    format: 'zenpa-backup', version: '0.1.0', schemaVersion: 1, exportedAt: legacyBill.createdAt,
    data: { bills: [legacyBill], accounts, categories, subscriptions: [], renewals: [], settings: { defaultAccountId: 'wechat' } },
  })
}

export async function runTests(groups: string[]) {
  const legacyBackup = await createLegacyDatabase()
  const results: { name: string; error?: string }[] = []
  async function test(group: string, name: string, run: () => Promise<void>) {
    if (groups.length && !groups.includes(group)) return
    try { await run(); results.push({ name }) }
    catch (error) { results.push({ name, error: (error as Error).stack ?? String(error) }) }
  }

  await test('A', '原地升级 v1 IndexedDB 并拒绝旧版 JSON', async () => {
    const live = await repository.readSnapshot()
    equal(live.bills[0].id, 'old-bill')
    equal(live.accounts.find(row => row.id === 'wechat')?.type, 'wechat')
    equal(live.accounts.find(row => row.id === 'wechat')?.initialBalanceFen, 8000)
    equal(live.transfers.length, 0)
    await rejects(async () => readBackup(legacyBackup), '不兼容')
  })
  await test('A', '转账、账单与信用卡余额准确回算', async () => {
    const credit = await repository.saveAccount({ name: '信用卡', type: 'credit', icon: 'credit', disabled: false, initialBalanceFen: -200, creditLimitFen: 10000 })
    const transferInput = { fromAccountId: 'wechat', toAccountId: credit.id, amountFen: 130, date, note: '还款' }
    const balances = async (through = date) => {
      const { accounts, bills, transfers } = await repository.readSnapshot()
      return accountBalances(accounts, bills, transfers, through)
    }
    await rejects(() => repository.saveTransfer({ ...transferInput, toAccountId: 'wechat' }), '须不同')
    await rejects(() => repository.saveTransfer({ ...transferInput, toAccountId: 'missing' }), '请选择启用')
    await rejects(() => repository.saveTransfer({ ...transferInput, amountFen: 1.2 }), '有效的金额')
    const transfer = await repository.saveTransfer(transferInput)
    equal((await balances()).get('wechat'), 7770n)
    equal((await balances()).get(credit.id), -70n)
    equal(creditPosition(credit, (await balances()).get(credit.id)!).available, 9930n)
    equal(summarize((await repository.readSnapshot()).bills).expense, 100n)
    equal((await balances('2025-02-28')).get('wechat'), 8000n)
    await repository.saveTransfer({ ...transferInput, toAccountId: 'cash', amountFen: 150 }, transfer.id)
    equal((await balances()).get(credit.id), -200n)
    equal((await balances()).get('cash'), 650n)
    await repository.deleteTransfer(transfer.id)
    equal((await balances()).get('wechat'), 7900n)
    equal((await balances()).get('cash'), 500n)

    const billInput = { type: 'income' as const, categoryId: 'old-pay', accountId: 'cash', amountFen: 70, date, note: '' }
    const bill = await repository.saveBill(billInput)
    equal((await balances()).get('cash'), 570n)
    await repository.saveBill({ ...billInput, accountId: 'wechat', amountFen: 90 }, bill)
    equal((await balances()).get('cash'), 500n)
    equal((await balances()).get('wechat'), 7990n)
    await repository.deleteBill(bill.id)
    equal((await balances()).get('wechat'), 7900n)
  })
  await test('A', '停用保护、默认账户切换与转账备份', async () => {
    const snapshot = await repository.readSnapshot()
    const wechat = snapshot.accounts.find(row => row.id === 'wechat')!
    const data = { fromAccountId: 'wechat', toAccountId: 'cash', amountFen: 81, date, note: '' }
    const transfer = await repository.saveTransfer(data)
    await repository.saveAccount({ ...wechat, disabled: true }, wechat.id)
    equal((await repository.readSnapshot()).settings.defaultAccountId === wechat.id, false)
    await rejects(() => repository.saveTransfer(data), '请选择启用')
    await repository.saveTransfer({ ...data, amountFen: 84 }, transfer.id)
    await rejects(() => repository.deleteAccount(wechat), '已有交易')
    const backedUp = readBackup(createBackup(await workspaceRepository.createWorkspaceBackup())).books[0].data
    equal(backedUp.transfers[0].amountFen, 84)
    equal(backedUp.accounts.find(row => row.id === 'wechat')?.disabled, true)
    await workspaceRepository.restoreWorkspace({ activeBookId: MAIN_BOOK_ID, books: [{ id: MAIN_BOOK_ID, name: '日常生活', data: backedUp }] })
    equal((await repository.readSnapshot()).transfers[0].amountFen, 84)
  })
  await test('B', '预算按月份与分类计算，转账不占用预算', async () => {
    const input = { month: '2025-03', categoryId: '', amountFen: 175 }
    const total = await repository.saveBudget(input)
    const changed = await repository.saveBudget({ ...input, amountFen: 50 })
    equal(changed.id, total.id)
    const category = await repository.saveBudget({ ...input, categoryId: 'old-food', amountFen: 150 })
    await rejects(() => repository.saveBudget({ ...input, categoryId: 'old-pay' }), '请选择支出')
    const data = await repository.readSnapshot()
    const spending = monthlySpending(data.bills, input.month)
    equal(budgetUsage(changed, spending).rate, 200)
    equal(budgetUsage(changed, spending).over, true)
    equal(budgetUsage(category, spending).remaining, 50n)
    equal(monthlySpending(data.bills, '2025-02').get(''), 0n)
    equal(readBackup(createBackup(await workspaceRepository.createWorkspaceBackup())).books[0].data.budgets.length, 2)
    await repository.deleteBudget(total.id)
    equal((await repository.readSnapshot()).budgets.length, 1)
  })
  await test('C', '月历按周一开列、闰月长度和日收支准确', async () => {
    const data = await repository.readSnapshot()
    const march = calendarMonth('2025-03', data.bills)
    equal(march.offset, 5)
    equal(march.days.length, 31)
    equal(march.days[0].expense, 100n)
    equal(march.days[1].records.length, 0)
    equal(calendarMonth('2024-02', data.bills).days.length, 29)
  })
  await test('D', '跨月日期范围与类型、账户、标签、金额和备注组合', async () => {
    const data = await repository.readSnapshot()
    const bill = data.bills[0]
    const input = { ...emptyFilters, start: '2025-02-01', end: '2025-03-01',
      type: 'expense' as const, categoryId: 'old-food', accountId: 'wechat', tagId: 'test',
      minimum: '1.00', maximum: '1.00', note: ' 旧数据 ' }
    const rows = [{ ...bill, tagIds: ['test'] }, { ...bill, id: 'other', date: '2025-03-02' },
      { ...bill, id: 'different-account', accountId: 'cash' }]
    equal(queryBills(rows, '2025-02', input).results[0].id, 'old-bill')
    equal(queryBills(rows, '2025-02', input).results.length, 1)
    equal(queryBills(rows, '2025-02', emptyFilters).results.length, 0)
    equal(queryBills(rows, '2025-02', { ...input, minimum: '1.01' }).error, '请检查金额区间')
    equal(queryBills(rows, '2025-02', { ...input, end: '2025-01-01' }).error, '请检查日期范围')
  })
  await test('E', '标签可多选，删除只解除关联，模板保留金额与账户', async () => {
    const first = await repository.saveTag('常用')
    const second = await repository.saveTag('报销')
    await rejects(() => repository.saveTag('常用'), '此标签已存在')
    const original = (await repository.readSnapshot()).bills[0]
    await repository.saveBill({ ...original, tagIds: [second.id, first.id, second.id] }, original)
    await repository.saveTag('公司报销', second.id)
    equal((await repository.readSnapshot()).bills[0].tagIds?.length, 2)
    await repository.deleteTag(first.id)
    equal((await repository.readSnapshot()).bills[0].tagIds?.join(','), second.id)
    await rejects(() => repository.saveBill({ ...original, tagIds: [first.id] }, original), '部分标签已删除')
    const template = await repository.saveTemplate({ name: '午饭', type: 'expense', categoryId: 'old-food', accountId: 'cash', amountFen: 1999, note: '常去' })
    equal(readBackup(createBackup(await workspaceRepository.createWorkspaceBackup())).books[0].data.templates[0].amountFen, 1999)
    await repository.deleteTemplate(template.id)
    equal((await repository.readSnapshot()).templates.length, 0)
  })
  await test('F', '多账本数据隔离、跨账本关联拒绝与全量备份', async () => {
    const first = await repository.readSnapshot()
    const trip = await workspaceRepository.saveBook('旅行')
    const other = repositoryForBook(trip.id)
    const second = await other.readSnapshot()
    equal(second.bills.length, 0)
    equal(second.budgets.length, 0)
    equal(first.bills[0].id, 'old-bill')
    equal((await workspaceRepository.readWorkspace()).activeBookId, trip.id)
    const expense = { type: 'expense' as const, categoryId: second.categories.find(row => row.type === 'expense')!.id,
      accountId: second.settings.defaultAccountId, date, amountFen: 1250, note: '旅行车票' }
    await rejects(() => other.saveBill({ ...expense, accountId: first.settings.defaultAccountId }), '请选择有效的账户')
    await rejects(() => other.saveBill({ ...expense, categoryId: 'old-food' }), '请选择对应')
    await rejects(() => other.saveBill(expense, first.bills[0]), '这笔账单已删除')
    const photo = await new Promise<Blob>(resolve => document.createElement('canvas').toBlob(blob => resolve(blob!), 'image/webp'))
    const imageId = await imageHash(photo)
    const release = imageRepository.registerDrafts(new Map([[imageId, photo]]))
    const newBill = await other.saveBill({ ...expense, imageId })
    release()
    await repository.deleteBill(newBill.id)
    equal((await other.readSnapshot()).bills[0].id, newBill.id)
    await other.saveBudget({ month: '2025-03', categoryId: '', amountFen: 1500 })
    await repository.saveBudget({ month: '2025-03', categoryId: '', amountFen: 500 })
    equal((await other.readSnapshot()).budgets[0].amountFen, 1500)
    equal((await repository.readSnapshot()).budgets.find(row => row.categoryId === '')?.amountFen, 500)
    const { data: backup, images } = await readZip(await createZip(await workspaceRepository.backupFiles()))
    equal(images.size, 1)
    equal(backup.books.length, 2)
    await workspaceRepository.switchBook(MAIN_BOOK_ID)
    await workspaceRepository.restoreWorkspace(backup, images)
    equal(await imageHash((await imageRepository.get(imageId))!), imageId)
    equal((await workspaceRepository.readWorkspace()).activeBookId, trip.id)
    equal((await repositoryForBook(trip.id).readSnapshot()).bills[0].amountFen, 1250)
    equal((await repository.readSnapshot()).bills[0].amountFen, 100)
    const invalid = structuredClone(backup)
    invalid.books[0].data.bills.push(invalid.books[0].data.bills[0])
    await rejects(() => workspaceRepository.restoreWorkspace(invalid, images), 'ConstraintError')
    equal((await repository.readSnapshot()).bills[0].amountFen, 100)
    equal((await repositoryForBook(trip.id).readSnapshot()).bills[0].amountFen, 1250)
  })
  await test('G', '总资产、负债与趋势使用历史交易余额', async () => {
    const data = await repository.readSnapshot()
    const card = { id: 'credit-sample', name: '信用卡', type: 'credit' as const, icon: 'credit', disabled: false,
      creditLimitFen: 1000000, initialBalanceFen: -150 }
    const sample = { ...data, accounts: [...data.accounts.filter(row => row.type !== 'credit'), card],
      transfers: [{ id: 'payment', fromAccountId: 'wechat', toAccountId: card.id, amountFen: 120,
        createdAt: legacyBill.createdAt, date: '2025-04-01', note: '还款' }] }
    const before = assetPositions(sample, '2025-03-31')
    const after = assetPositions(sample, '2025-04-30')
    equal(before.totalAssets, 8400n)
    equal(before.totalLiabilities, 150n)
    equal(after.totalAssets, 8280n)
    equal(after.totalLiabilities, 30n)
    equal(before.net, after.net)
    equal(assetTrend(sample, '2025-04-30').map(row => row.net).join(','), '8250,8250')
  })
  await test('H', 'CSV 字段映射、引号换行、金额与日期校验和重复识别', async () => {
    const data = await repository.readSnapshot()
    const pay = data.accounts.find(row => row.id === data.settings.defaultAccountId)!
    await repository.saveBill({ type: 'expense', amountFen: 110, date: '2025-03-30', accountId: pay.id, categoryId: 'old-food', note: '重复;备注' })
    const csv = 'when;gross;flow;bucket;wallet;description\r\n'
      + '30/03/2025;"¥1.10";O;餐饮;' + pay.name + ';"重复;备注"\r\n'
      + '31/03/2025;"CNY 1,234.60";I;工资;' + pay.name + ';"第一行\r\n第二行' + '"'.repeat(3) + '\r\n'
      + '31/02/2025;4;O;餐饮;;错误日期\r\n'
      + '22/03/2025;1 2;O;餐饮;;错误金额\r\n'
      + '22/03/2025;4;UNKNOWN;餐饮;;错误类型\r\n'
      + '23/03/2025;8;O;外部类别;其他钱包;备用映射'
    const doc = parseCsv(csv)
    const mapping = { ...initialMapping(doc, data), columns: { date: 0, amount: 1, type: 2, category: 3, account: 4, note: 5 },
      typeMode: 'column' as const, dateOrder: 'dmy' as const, expenseValue: 'O', incomeValue: 'I' }
    const sources = [
      { filename: '2025.csv', document: doc, mapping },
      { filename: '2026.csv', document: { ...doc, rows: [doc.rows[0]] }, mapping },
    ]
    const review = reviewCsvBatch(sources, await repository.readSnapshot())
    equal(review.crossFileDuplicates, 1)
    equal(review.entries.length, 3)
    equal(review.errors.map(row => row.line).join(','), '5,6,7')
    equal(review.entries[0].duplicate, true)
    equal(review.entries[1].bill.amountFen, 123460)
    equal(review.entries[1].bill.note, '第一行\n第二行"')
    equal(review.entries[2].newCategory, '外部类别')
    const safeImport = review.entries.filter(row => !row.duplicate)
    const before = (await repository.readSnapshot()).bills.length
    await rejects(() => repository.importBills([safeImport[0], { ...safeImport[1], bill: { ...safeImport[1].bill, accountId: 'invalid' } }]), '已变更')
    equal((await repository.readSnapshot()).bills.length, before)
    equal(await repository.importBills(safeImport), 2)
    await rejects(() => repository.importBills(safeImport.slice(0, 1)), '疑似重复')
    equal(await repository.importBills([review.entries[0]]), 1)
    const after = await repository.readSnapshot()
    equal(after.bills.filter(row => row.source === 'import').length, 3)
    const exported = parseCsv(createCsv(after))
    equal(exported.rows.length, after.bills.length)
    equal(initialMapping(exported, after).columns.amount, 2)
  })
  await test('I', '升级后订阅仍须确认，重复确认与账单变更保持一致', async () => {
    const data = await repository.readSnapshot()
    const subscription = await repository.saveSubscription({
      name: '续费回归', categoryId: 'old-food', accountId: data.settings.defaultAccountId, icon: 'repeat',
      status: 'active', amountMinor: 2000, currency: 'CNY', period: 1, nextRenewalDate: '2025-01-31',
      trialEndDate: '', lastUsedDate: '', note: '', reminderDays: 3,
    })
    equal((await repository.readSnapshot()).bills.length, data.bills.length)
    const pair = await Promise.allSettled([repository.confirmRenewal(subscription, 230, date), repository.confirmRenewal(subscription, 230, date)])
    equal(pair.filter(row => row.status === 'fulfilled').length, 1)
    const paid = pair.find(row => row.status === 'fulfilled')!.value
    equal(paid.source, 'subscription')
    const live = await repository.readSnapshot()
    equal(live.subscriptions.find(row => row.id === subscription.id)?.nextRenewalDate, '2025-02-28')
    await repository.saveBill({ ...paid, amountFen: 220 }, paid)
    equal((await repository.readSnapshot()).renewals.find(row => row.id === paid.id)?.amountFen, 220)
    await repository.deleteBill(paid.id)
    await rejects(() => repository.confirmRenewal(subscription, 230, date), '周期已处理')
    equal((await repository.readSnapshot()).renewals.some(row => row.id === paid.id), true)
  })
  return results
}
