import { parseAmount, validDate } from './format'
import type { BillInput, BillType, Snapshot } from './model'

type Column = 'date' | 'amount' | 'type' | 'category' | 'note'
type DateOrder = 'ymd' | 'dmy' | 'mdy'
type TypeMode = 'column' | 'signed' | BillType
export interface CsvMapping {
  columns: Record<Column, number | null>
  dateOrder: DateOrder
  typeMode: TypeMode
  expenseValue: string
  incomeValue: string
  expenseCategory: string
  incomeCategory: string
}
interface CsvRow { line: number; cells: string[] }
export interface CsvDocument { headers: string[]; rows: CsvRow[] }
export interface CsvSource { filename: string; document: CsvDocument; mapping: CsvMapping }
export type CsvCategoryChoice = { categoryId: string } | { newName: string }
export interface CsvCategory {
  key: string; type: BillType; name: string; count: number; matchedId?: string
  choice: CsvCategoryChoice; error?: string
}
export interface BillImport { bill: BillInput; newCategory?: string; existingCount: number }
export interface CsvPreview extends BillImport { filename: string; line: number; categoryName: string }
interface CsvEntry extends CsvPreview { duplicate: boolean }
interface CsvError { filename: string; line: number; error: string }

// 只提供表头，避免用户把示例账单一起记入账本。
export const csvTemplate = '\uFEFF日期,收支类型,类别,账户,金额,备注\r\n'

const delimiters = [',', '\t', ';']
const normalize = (value: string) => value.normalize('NFKC').trim().toLocaleLowerCase()
const aliases: Record<Column, string[]> = {
  date: ['日期', '账单日期', '记账日期', '交易日期', '账单时间', '交易时间', '支付时间', '记账时间', '时间', 'date', 'datetime'],
  amount: ['金额', '金额(元)', '交易金额', '交易金额(元)', '收支金额', '支付金额', 'amount'],
  type: ['收支', '收支类型', '收支方向', '类型', '交易类型', 'type', 'direction'],
  category: ['分类', '交易分类', '账单分类', '类别', 'category'],
  note: ['备注', '账单备注', '说明', '摘要', '交易说明', 'note', 'description', 'memo'],
}
const expenseValues = ['支出', '付款', '消费', 'expense', 'debit', 'outflow']
const incomeValues = ['收入', '收款', '入账', 'income', 'credit', 'inflow']

export function decodeCsv(buffer: ArrayBuffer) {
  const bytes = new Uint8Array(buffer)
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder('utf-16le').decode(buffer)
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder('utf-16be').decode(buffer)
  try { return new TextDecoder('utf-8', { fatal: true }).decode(buffer) }
  catch {
    try { return new TextDecoder('gb18030', { fatal: true }).decode(buffer) }
    catch { throw new Error('无法识别文件编码，请另存为 UTF-8 CSV 后重试') }
  }
}

function detectDelimiter(text: string) {
  const counts = delimiters.map(() => 0)
  let quoted = false
  for (const char of text) {
    if (char === '"') quoted = !quoted
    if (quoted) continue
    if (char === '\r' || char === '\n') break
    const index = delimiters.indexOf(char)
    if (index >= 0) counts[index]++
  }
  return delimiters[counts.indexOf(Math.max(...counts))]
}

export function parseCsv(content: string): CsvDocument {
  const text = content.replace(/^\uFEFF/, '')
  const meaningful = text.replace(/^(?:[ \t]*\r?\n)+/, '')
  const separator = detectDelimiter(meaningful)
  const rows: CsvRow[] = []
  let cells: string[] = []
  let cell = ''
  let line = 1
  let rowLine = 1
  let quoted = false
  let closed = false
  const pushCell = () => { cells.push(cell); cell = ''; closed = false }
  const pushRow = () => {
    pushCell()
    if (cells.some(value => value.trim() !== '')) rows.push({ line: rowLine, cells })
    cells = []
  }

  for (let i = 0; i < text.length; i++) {
    const char = text[i]
    const newline = char === '\r' || char === '\n'
    if (newline) {
      if (char === '\r' && text[i + 1] === '\n') i++
      line++
    }
    if (quoted) {
      if (char === '"' && text[i + 1] === '"') { cell += '"'; i++ }
      else if (char === '"') { quoted = false; closed = true }
      else cell += newline ? '\n' : char
      continue
    }
    if (newline) { pushRow(); rowLine = line; continue }
    if (char === separator) { pushCell(); continue }
    if (char === '"' && !cell && !closed) { quoted = true; continue }
    if (closed && (char === ' ' || char === '\t')) continue
    if (closed || char === '"') throw new Error('第 ' + line + ' 行的引号格式有误')
    cell += char
  }
  if (quoted) throw new Error('第 ' + rowLine + ' 行的引号没有闭合')
  if (cells.length || cell || closed) pushRow()
  const headings = rows.shift()
  if (!headings || headings.cells.length < 2) throw new Error('请选择带表头的 CSV 或 TSV 文件')
  if (!rows.length) throw new Error('表格中没有账单，请在表头下方填写账单后重试')
  return { headers: headings.cells.map((value, index) => value.trim() || '第 ' + (index + 1) + ' 列'), rows }
}

export function initialMapping(document: CsvDocument, data: Pick<Snapshot, 'categories'>): CsvMapping {
  const field = (column: Column) => {
    const index = document.headers.findIndex(header => aliases[column].includes(normalize(header)))
    return index < 0 ? null : index
  }
  const category = (type: BillType, name: string) => data.categories.find(row => row.type === type && row.name === name)?.id
    ?? data.categories.find(row => row.type === type)?.id ?? ''
  const columns = {
    date: field('date'), amount: field('amount'), type: field('type'),
    category: field('category'), note: field('note'),
  }
  return {
    columns, dateOrder: 'ymd', typeMode: 'column', expenseValue: '', incomeValue: '',
    expenseCategory: category('expense', '其他'), incomeCategory: category('income', '其他'),
  }
}

export function csvDate(value: string, order: DateOrder) {
  const source = normalize(value)
  const standard = /^(\d{4})([-/.])(\d{1,2})\2(\d{1,2})(.*)$/.exec(source)
  const chinese = /^(\d{4})年(\d{1,2})月(\d{1,2})日?(.*)$/.exec(source)
  const compact = /^(\d{4})(\d{2})(\d{2})()$/.exec(source)
  const alternate = /^(\d{1,2})([-/.])(\d{1,2})\2(\d{4})(.*)$/.exec(source)
  let parts: string[]
  if (standard) parts = [standard[1], standard[3], standard[4], standard[5]]
  else if (chinese) parts = chinese.slice(1)
  else if (compact) parts = compact.slice(1)
  else if (alternate && order !== 'ymd') {
    parts = [alternate[4], alternate[order === 'dmy' ? 3 : 1], alternate[order === 'dmy' ? 1 : 3], alternate[5]]
  } else return ''
  const [year, month, day, time] = parts
  if (time && !/^[ t](?:[01]?\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d+)?)?(?:z|[+-](?:[01]\d|2[0-3]):?[0-5]\d)?$/.test(time)) return ''
  const result = year + '-' + month.padStart(2, '0') + '-' + day.padStart(2, '0')
  return validDate(result) ? result : ''
}

function csvAmount(value: string) {
  const normalized = normalize(value).replaceAll('−', '-')
  const parens = normalized.startsWith('(') && normalized.endsWith(')')
  const amount = parens ? normalized.slice(1, -1).trim() : normalized
  const match = /^([+-])?\s*(?:cny|¥)?\s*([+-])?\s*(\d+(?:,\d{3})*(?:\.\d{1,2})?|\.\d{1,2})\s*(?:cny|元)?$/.exec(amount)
  if (!match) return null
  const [, prefix, afterSymbol, digits] = match
  if ((prefix && afterSymbol) || (parens && (prefix || afterSymbol))) return null
  if (digits.includes(',') && !/^\d{1,3}(?:,\d{3})+(?:\.\d{1,2})?$/.test(digits)) return null
  const sign = parens || (prefix ?? afterSymbol) === '-' ? '-' : ''
  return parseAmount(sign + (digits.startsWith('.') ? '0' : '') + digits.replaceAll(',', ''), 2, true)
}

export function csvCategoryKey(type: BillType, name: string) {
  return JSON.stringify([type, normalize(name)])
}

export function duplicateBillKey(bill: Pick<BillInput, 'date' | 'type' | 'amountFen' | 'note'>, categoryName: string) {
  return JSON.stringify([bill.date, bill.type, normalize(categoryName), bill.amountFen, normalize(bill.note).replace(/\s+/g, ' ')])
}

export function csvMappingIssue({ columns, typeMode, expenseValue, incomeValue }: CsvMapping) {
  if (columns.date === null || columns.amount === null) return '请选择日期和金额对应的列'
  if (typeMode === 'column') {
    if (columns.type === null) return '请选择收支类型列，或更改收支识别方式'
    const expense = normalize(expenseValue)
    const income = normalize(incomeValue)
    const expenses = expense ? [expense] : expenseValues
    const incomes = income ? [income] : incomeValues
    if (expenses.some(value => incomes.includes(value))) return '支出和收入的识别值不能相同'
  }
  return ''
}

const categoryAliases: Partial<Record<string, string>> = { 居家: '居住' }

export function reviewCsvBatch(sources: CsvSource[], data: Snapshot, choices: Readonly<Record<string, CsvCategoryChoice>> = {}) {
  const mapped = new Map<string, CsvCategory>()
  const errors: CsvError[] = []
  const entries: CsvEntry[] = []
  const missing = sources.some(({ mapping }) => csvMappingIssue(mapping))
  const byId = new Map(data.categories.map(row => [row.id, row]))
  const byName = new Map(data.categories.map(row => [csvCategoryKey(row.type, row.name), row]))
  const localCounts = new Map<string, number>()
  const mergedCounts = new Map<string, number>()
  const crossFileRows: CsvPreview[] = []
  let sameFileRepeats = 0
  let validCount = 0

  for (const bill of data.bills) {
    const key = duplicateBillKey(bill, byId.get(bill.categoryId)?.name ?? bill.categoryId)
    localCounts.set(key, (localCounts.get(key) ?? 0) + 1)
  }

  function getCategory(type: BillType, name: string, fallback: string): CsvCategory {
    const key = csvCategoryKey(type, name || fallback)
    const existing = mapped.get(key)
    if (existing) return existing
    const normalized = normalize(name)
    const alias = normalized === '其它' ? '其他' : categoryAliases[normalized]
    const matched = name ? byName.get(key) ?? (alias ? byName.get(csvCategoryKey(type, alias)) : undefined) : byId.get(fallback)
    const choice = choices[key] ?? (matched ? { categoryId: matched.id } : { newName: name })
    const category: CsvCategory = { key, type, name, count: 0, matchedId: matched?.id, choice }
    if ('categoryId' in choice) {
      if (byId.get(choice.categoryId)?.type !== type) category.error = '请选择同类型的分类'
    } else if (!choice.newName.trim()) category.error = '请输入新分类名称'
    else if (byName.has(csvCategoryKey(type, choice.newName))) category.error = '此名称已存在，请归并或改名'
    mapped.set(key, category)
    return category
  }

  for (const { filename, document, mapping } of sources) {
    if (csvMappingIssue(mapping)) continue
    const fileCounts = new Map<string, number>()
    const { columns, typeMode } = mapping
    const recognizedIncome = normalize(mapping.incomeValue)
    const recognizedExpense = normalize(mapping.expenseValue)

    for (const row of document.rows) {
      const value = (column: Column) => columns[column] === null ? '' : row.cells[columns[column]]?.trim() ?? ''
      if (row.cells.length !== document.headers.length) {
        errors.push({ filename, line: row.line, error: '列数与表头不同' })
        continue
      }
      const date = csvDate(value('date'), mapping.dateOrder)
      const amount = csvAmount(value('amount'))
      let type: BillType | undefined
      if (typeMode === 'column') {
        const label = normalize(value('type'))
        if (recognizedIncome ? label === recognizedIncome : incomeValues.includes(label)) type = 'income'
        if (recognizedExpense ? label === recognizedExpense : expenseValues.includes(label)) type = 'expense'
      } else if (typeMode === 'signed') type = amount !== null && amount < 0 ? 'expense' : 'income'
      else type = typeMode
      if (!date || !amount || !type) {
        const error = !date ? '日期无效' : !amount ? '金额须为非零且最多两位小数' : '无法识别收支类型'
        errors.push({ filename, line: row.line, error })
        continue
      }
      validCount++
      const name = value('category')
      const category = getCategory(type, name, type === 'income' ? mapping.incomeCategory : mapping.expenseCategory)
      category.count++
      if (category.error) continue
      const categoryId = 'categoryId' in category.choice ? category.choice.categoryId : ''
      const newCategory = 'newName' in category.choice ? category.choice.newName.trim() : undefined
      const categoryName = newCategory ?? byId.get(categoryId)!.name
      const bill: BillInput = { date, type, categoryId, amountFen: Math.abs(amount), note: value('note') }
      const key = duplicateBillKey(bill, categoryName)
      const occurrence = (fileCounts.get(key) ?? 0) + 1
      fileCounts.set(key, occurrence)
      if (occurrence > 1) sameFileRepeats++
      const existingCount = localCounts.get(key) ?? 0
      const entry = { filename, line: row.line, bill, newCategory, categoryName, existingCount }
      if (occurrence <= (mergedCounts.get(key) ?? 0)) {
        crossFileRows.push(entry)
        continue
      }
      entries.push({ ...entry, duplicate: occurrence <= existingCount })
    }

    for (const [key, count] of fileCounts) {
      if (count > (mergedCounts.get(key) ?? 0)) mergedCounts.set(key, count)
    }
  }
  return { entries, errors, missing, categories: [...mapped.values()], crossFileRows, crossFileDuplicates: crossFileRows.length, sameFileRepeats, validCount }
}

// 预览和导入回执都只统计本次实际选中的行。
export function summarizeCsv(rows: CsvPreview[]) {
  const months = new Map<string, { month: string; count: number; expense: bigint; income: bigint }>()
  const additions = new Set<string>()
  let first = ''
  let last = ''
  const total = { expense: 0n, income: 0n }
  for (const { bill: { date, type, amountFen }, newCategory } of rows) {
    if (!first || date < first) first = date
    if (date > last) last = date
    if (newCategory) additions.add(csvCategoryKey(type, newCategory))
    const month = date.slice(0, 7)
    const group = months.get(month) ?? { month, count: 0, expense: 0n, income: 0n }
    group.count++
    group[type] += BigInt(amountFen)
    total[type] += BigInt(amountFen)
    months.set(month, group)
  }
  return {
    ...total, count: rows.length, first, last, added: additions.size,
    months: [...months.values()].sort((a, b) => b.month.localeCompare(a.month)),
  }
}
