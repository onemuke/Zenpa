import { parseAmount, validDate } from './format'
import type { BillInput, BillType, Snapshot } from './model'

type Column = 'date' | 'amount' | 'type' | 'category' | 'account' | 'note'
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
  defaultAccountId: string
}
interface CsvRow { line: number; cells: string[] }
export interface CsvDocument { headers: string[]; rows: CsvRow[] }
export interface CsvEntry { line: number; bill: BillInput; duplicate: boolean; note: string }
export interface BillImport { bill: Omit<BillInput, 'tagIds'>; duplicateAccepted: boolean }

const delimiters = [',', '\t', ';']
const normalize = (value: string) => value.normalize('NFKC').trim().toLocaleLowerCase()
const aliases: Record<Column, string[]> = {
  date: ['日期', '账单日期', '记账日期', '交易日期', '账单时间', '交易时间', '支付时间', '记账时间', '时间', 'date', 'datetime'],
  amount: ['金额', '金额(元)', '交易金额', '交易金额(元)', '收支金额', '支付金额', 'amount'],
  type: ['收支', '收支类型', '收支方向', '类型', '交易类型', 'type', 'direction'],
  category: ['分类', '交易分类', '账单分类', '类别', 'category'],
  account: ['账户', '支付账户', '支付方式', '资金账户', '付款方式', 'account'],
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
  if (!headings || headings.cells.length < 2 || !rows.length) throw new Error('请选择包含表头和账单行的 CSV 文件')
  return { headers: headings.cells.map((value, index) => value.trim() || '第 ' + (index + 1) + ' 列'), rows }
}

export function initialMapping(document: CsvDocument, data: Snapshot): CsvMapping {
  const field = (column: Column) => {
    const index = document.headers.findIndex(header => aliases[column].includes(normalize(header)))
    return index < 0 ? null : index
  }
  const category = (type: BillType, name: string) => data.categories.find(row => row.type === type && row.name === name)?.id
    ?? data.categories.find(row => row.type === type)?.id ?? ''
  const columns = {
    date: field('date'), amount: field('amount'), type: field('type'),
    category: field('category'), account: field('account'), note: field('note'),
  }
  return {
    columns, dateOrder: 'ymd', typeMode: columns.type === null ? 'signed' : 'column', expenseValue: '', incomeValue: '',
    expenseCategory: category('expense', '其他支出'), incomeCategory: category('income', '其他收入'),
    defaultAccountId: data.settings.defaultAccountId,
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

export function duplicateBillKey(bill: BillInput) {
  return JSON.stringify([bill.date, bill.type, bill.accountId, bill.amountFen])
}

export function reviewCsv(document: CsvDocument, mapping: CsvMapping, data: Snapshot) {
  const entries: CsvEntry[] = []
  const errors: { line: number; error: string }[] = []
  const { columns, typeMode } = mapping
  if (columns.date === null || columns.amount === null || (typeMode === 'column' && columns.type === null)) {
    return { entries, errors, missing: true }
  }
  const known = new Set(data.bills.map(duplicateBillKey))
  const categories = new Map(data.categories.map(row => [row.type + ':' + normalize(row.name), row]))
  const accounts = new Map(data.accounts.filter(row => !row.disabled).map(row => [normalize(row.name), row]))
  const categoryIds = new Map(data.categories.map(row => [row.id, row.type]))
  const fallbackAccount = data.accounts.find(row => row.id === mapping.defaultAccountId && !row.disabled)

  for (const row of document.rows) {
    const value = (column: Column) => columns[column] === null ? '' : row.cells[columns[column]]?.trim() ?? ''
    if (row.cells.length !== document.headers.length) {
      errors.push({ line: row.line, error: '列数与表头不同' })
      continue
    }
    const date = csvDate(value('date'), mapping.dateOrder)
    const amount = csvAmount(value('amount'))
    const label = normalize(value('type'))
    let type: BillType | undefined
    if (typeMode === 'column') {
      const income = normalize(mapping.incomeValue)
      const expense = normalize(mapping.expenseValue)
      if (label && ((income && label === income) || (!income && incomeValues.includes(label)))) type = 'income'
      if (label && ((expense && label === expense) || (!expense && expenseValues.includes(label)))) type = 'expense'
    } else if (typeMode === 'signed') {
      type = amount !== null && amount < 0 ? 'expense' : 'income'
    } else type = typeMode

    const accountName = value('account')
    const categoryName = value('category')
    const matchedAccount = accounts.get(normalize(accountName))
    const accountId = matchedAccount?.id ?? fallbackAccount?.id
    const matchedCategory = type && categories.get(type + ':' + normalize(categoryName))
    const categoryId = (matchedCategory && matchedCategory.id) || (type === 'income' ? mapping.incomeCategory : mapping.expenseCategory)
    const error = !date ? '日期无效' : !amount ? '金额须为非零且最多两位小数' : !type ? '无法识别收支类型'
      : !accountId ? '请选择备用账户' : categoryIds.get(categoryId) !== type ? '请选择对应的备用分类' : ''

    if (error || !type || !amount || !accountId) { errors.push({ line: row.line, error }); continue }

    const bill: BillInput = { date, type, accountId, categoryId, amountFen: Math.abs(amount), note: value('note') }
    const key = duplicateBillKey(bill)
    const note = [accountName && !matchedAccount && '账户已匹配到备用账户', categoryName && !matchedCategory && '分类已匹配到备用分类']
      .filter(Boolean).join(' · ')
    entries.push({ line: row.line, bill, duplicate: known.has(key), note })
    known.add(key)
  }
  return { entries, errors, missing: false }
}
