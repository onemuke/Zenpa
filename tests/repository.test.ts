import { createZip, readZip } from '../src/data/archive'
import { imageHash } from '../src/data/image'
import { initialMapping, parseCsv, reviewCsvBatch } from '../src/data/csv'
import { budgetUsage, monthlySpending } from '../src/data/budgets'
import { calendarMonth } from '../src/data/calendar'
import { emptyFilters, queryBills } from '../src/data/bill-query'
import { createBackup, createCsv, readBackup } from '../src/data/backup'
import { summarize } from '../src/data/format'
import { imageRepository, repository } from '../src/data/repository'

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
export async function runTests(groups: string[]) {
  const initial = await repository.saveBill({ type: 'expense', categoryId: 'food', amountFen: 100, date, note: '旧数据' })
  const results: { name: string; error?: string }[] = []
  async function test(group: string, name: string, run: () => Promise<void>) {
    if (groups.length && !groups.includes(group)) return
    try { await run(); results.push({ name }) }
    catch (error) { results.push({ name, error: (error as Error).stack ?? String(error) }) }
  }

  await test('A', '单账本数据与旧版 JSON 校验', async () => {
    const live = await repository.readSnapshot()
    equal(live.bills[0].id, initial.id)
    equal(live.bills[0].amountFen, 100)
    equal('accountId' in live.bills[0], false)
    equal('bookId' in live.bills[0], false)
    equal(summarize(live.bills).expense, 100n)
    const legacyBackup = JSON.stringify({ ...JSON.parse(createBackup(live)), schemaVersion: 1 })
    await rejects(async () => readBackup(legacyBackup), '不兼容')
  })
  await test('A', '账单新增、编辑、撤销与删除保持汇总准确', async () => {
    const billInput = { type: 'income' as const, categoryId: 'salary', amountFen: 70, date, note: '奖金' }
    const { bill, undo } = await repository.saveBillWithUndo(billInput)
    equal(summarize((await repository.readSnapshot()).bills).income, 70n)
    await repository.saveBill({ ...billInput, amountFen: 90 }, bill)
    equal(summarize((await repository.readSnapshot()).bills).income, 90n)
    await repository.deleteBill(bill.id)
    equal(summarize((await repository.readSnapshot()).bills).income, 0n)
    await rejects(() => repository.undoBillChange(undo.id), '无法撤销')
  })
  await test('B', '预算按月份与分类计算并支持备份', async () => {
    const input = { month: '2025-03', categoryId: '', amountFen: 175 }
    const total = await repository.saveBudget(input)
    const changed = await repository.saveBudget({ ...input, amountFen: 50 })
    equal(changed.id, total.id)
    const category = await repository.saveBudget({ ...input, categoryId: 'food', amountFen: 150 })
    await rejects(() => repository.saveBudget({ ...input, categoryId: 'salary' }), '请选择支出')
    const data = await repository.readSnapshot()
    const spending = monthlySpending(data.bills, input.month)
    equal(budgetUsage(changed, spending).rate, 200)
    equal(budgetUsage(changed, spending).over, true)
    equal(budgetUsage(category, spending).remaining, 50n)
    equal(monthlySpending(data.bills, '2025-02').get(''), 0n)
    equal(readBackup(createBackup(await repository.readSnapshot())).budgets.length, 2)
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
  await test('D', '跨月日期范围与类型、分类、金额和备注组合', async () => {
    const data = await repository.readSnapshot()
    const bill = data.bills[0]
    const input = { ...emptyFilters, start: '2025-02-01', end: '2025-03-01',
      type: 'expense' as const, categoryId: 'food',
      minimum: '1.00', maximum: '1.00', note: ' 旧数据 ' }
    const rows = [bill, { ...bill, id: 'other', date: '2025-03-02' },
      { ...bill, id: 'different-category', categoryId: 'other-cat' }]
    equal(queryBills(rows, '2025-02', input).results[0].id, initial.id)
    equal(queryBills(rows, '2025-02', input).results.length, 1)
    equal(queryBills(rows, '2025-02', emptyFilters).results.length, 0)
    equal(queryBills(rows, '2025-02', { ...input, minimum: '1.01' }).error, '请检查金额区间')
    equal(queryBills(rows, '2025-02', { ...input, end: '2025-01-01' }).error, '请检查日期范围')
  })
  await test('E', '模板保存、备份与删除', async () => {
    const template = await repository.saveTemplate({ name: '午饭', type: 'expense', categoryId: 'food', amountFen: 1999, note: '常去' })
    equal(readBackup(createBackup(await repository.readSnapshot())).templates[0].amountFen, 1999)
    await repository.deleteTemplate(template.id)
    equal((await repository.readSnapshot()).templates.length, 0)
  })
  await test('F', '带图片的完整 ZIP 备份、恢复与异常回滚', async () => {
    const photo = await new Promise<Blob>(resolve => document.createElement('canvas').toBlob(blob => resolve(blob!), 'image/webp'))
    const imageId = await imageHash(photo)
    const release = imageRepository.registerDrafts(new Map([[imageId, photo]]))
    const newBill = await repository.saveBill({ type: 'expense', categoryId: 'food', date, amountFen: 1250, note: '带图账单', imageId })
    release()
    await repository.saveBudget({ month: '2025-03', categoryId: '', amountFen: 500 })
    const { data: backup, images } = await readZip(await createZip(await repository.backupFiles()))
    equal(images.size, 1)
    await repository.deleteBill(newBill.id)
    await repository.restoreBackup(backup, images)
    equal(await imageHash((await imageRepository.get(imageId))!), imageId)
    equal((await repository.readSnapshot()).bills.find(row => row.id === newBill.id)?.amountFen, 1250)
    const invalid = structuredClone(backup)
    invalid.bills.push(invalid.bills[0])
    await rejects(() => repository.restoreBackup(invalid, images), 'ConstraintError')
    equal((await repository.readSnapshot()).bills.find(row => row.id === initial.id)?.amountFen, 100)
  })
  await test('H', 'CSV 字段映射、引号换行、金额与日期校验和重复识别', async () => {
    const data = await repository.readSnapshot()
    await repository.saveBill({ type: 'expense', amountFen: 110, date: '2025-03-30', categoryId: 'food', note: '重复;备注' })
    const csv = 'when;gross;flow;bucket;description\r\n'
      + '30/03/2025;"¥1.10";O;餐饮;"重复;备注"\r\n'
      + '31/03/2025;"CNY 1,234.60";I;工资;"第一行\r\n第二行' + '"'.repeat(3) + '\r\n'
      + '31/02/2025;4;O;餐饮;错误日期\r\n'
      + '22/03/2025;1 2;O;餐饮;错误金额\r\n'
      + '22/03/2025;4;UNKNOWN;餐饮;错误类型\r\n'
      + '23/03/2025;8;O;外部类别;备用映射'
    const doc = parseCsv(csv)
    const mapping = { ...initialMapping(doc, data), columns: { date: 0, amount: 1, type: 2, category: 3, note: 4 },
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
    await rejects(() => repository.importBills([safeImport[0], { ...safeImport[1], bill: { ...safeImport[1].bill, categoryId: 'invalid' }, newCategory: undefined }]), '已变更')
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
  await test('I', '订阅扣款须确认，重复确认与账单变更保持一致', async () => {
    const data = await repository.readSnapshot()
    const subscription = await repository.saveSubscription({
      name: '续费回归', categoryId: 'food', icon: 'repeat',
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
