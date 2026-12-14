import { Capacitor } from '@capacitor/core'
import { useMemo, useState } from 'react'
import { decodeCsv, initialMapping, parseCsv, reviewCsvBatch } from '../data/csv'
import type { CsvCategory, CsvCategoryChoice, CsvMapping, CsvSource } from '../data/csv'
import { money } from '../data/format'
import { billTypeLabels } from '../data/model'
import type { Snapshot } from '../data/model'
import { Select, SubHeader, useAction } from '../ui/controls'
import { Icon } from '../ui/icons'
import { useRepository } from '../ui/RepositoryProvider'

const fields = { date: '日期', amount: '金额', type: '收支类型', category: '分类', account: '账户', note: '备注' } as const
type Column = keyof typeof fields
const fieldKey = (source: CsvSource) => JSON.stringify(source.document.headers)

export function CsvImport({ data, back, openLedger }: { data: Snapshot; back: () => void; openLedger?: () => void }) {
  const repository = useRepository()
  const [sources, setSources] = useState<CsvSource[]>([])
  const [choices, setChoices] = useState<Record<string, CsvCategoryChoice>>({})
  const [includeDuplicates, setIncludeDuplicates] = useState(false)
  const [limit, setLimit] = useState(12)
  const [showAllErrors, setAllErrors] = useState(false)
  const [dragging, setDragging] = useState(false)
  const [done, setDone] = useState<number>()
  const fileTask = useAction()
  const task = useAction()
  const review = useMemo(() => reviewCsvBatch(sources, data, choices), [sources, data, choices])
  const columnGroups = [...new Map(sources.map(source => [fieldKey(source), source])).values()]
  const totalRows = sources.reduce((total, source) => total + source.document.rows.length, 0)
  const duplicates = review.entries.filter(row => row.duplicate).length
  const available = review.entries.length - (includeDuplicates ? 0 : duplicates)
  const pending = review.categories.filter(category => !category.matchedId)
  const matched = review.categories.filter(category => category.matchedId)
  const ready = sources.length > 0 && done === undefined
  const categoriesValid = !review.categories.some(category => category.error)

  function clearSelection() {
    task.clearError()
    setIncludeDuplicates(false)
    setLimit(12)
  }

  function choose(files: File[]) {
    if (!files.length || task.busy || fileTask.busy) return
    void fileTask.run(async () => {
      const ordered = [...files].sort((a, b) => a.name.localeCompare(b.name, 'zh-CN', { numeric: true }))
      const picked = await Promise.all(ordered.map(async file => {
        try {
          const document = parseCsv(decodeCsv(await file.arrayBuffer()))
          return { filename: file.name, document, mapping: initialMapping(document, data) }
        } catch (error) {
          throw new Error(file.name + ' · ' + (error instanceof Error ? error.message : '读取失败'))
        }
      }))
      clearSelection()
      setSources(picked)
      setChoices({})
      setDone(undefined)
      setAllErrors(false)
    })
  }

  function update(source: CsvSource, changes: Partial<CsvMapping>) {
    clearSelection()
    setSources(current => current.map(row => fieldKey(row) === fieldKey(source) ? { ...row, mapping: { ...row.mapping, ...changes } } : row))
  }

  function categoryEditor(category: CsvCategory) {
    return <CategoryMapping key={category.key} category={category} data={data} busy={task.busy}
      change={choice => {
        clearSelection()
        setChoices(current => ({ ...current, [category.key]: choice }))
      }} />
  }

  return <>
    <SubHeader title="导入 CSV 账单" back={back} backLabel="数据备份" />
    <section className="card budget-card import-file" data-dragging={dragging ? '' : undefined}
      onDragOver={event => { if (event.dataTransfer.types.includes('Files')) { event.preventDefault(); setDragging(true) } }}
      onDragLeave={event => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDragging(false) }}
      onDrop={event => { event.preventDefault(); setDragging(false); choose([...event.dataTransfer.files]) }}>
      <span className="record-icon"><Icon name="csv" size={20} /></span>
      <span className="row-copy">
        <strong>{fileTask.busy ? '正在读取文件…' : sources.length ? sources.length + ' 份账单文件' : '导入账单'}</strong>
        {sources.length ? <small>{totalRows.toLocaleString('zh-CN')} 行账单</small> : <small>选择或拖入 CSV、TSV 表格</small>}
      </span>
      <label className="secondary-button upload-field"><Icon name="upload" size={16} />{sources.length ? '更换' : '选文件'}
        <input type="file" multiple aria-label="选择 CSV 文件"
          accept={Capacitor.isNativePlatform() ? undefined : '.csv,.tsv,text/csv,text/tab-separated-values,text/plain'}
          onChange={event => { choose([...(event.currentTarget.files ?? [])]); event.currentTarget.value = '' }} disabled={task.busy || fileTask.busy} />
      </label>
    </section>
    {fileTask.error && <p className="form-error" role="alert">{fileTask.error}</p>}
    {done !== undefined && <div className="card budget-card import-success" role="status">
      <Icon name="check-circle" size={20} />
      <span className="row-copy">已导入 {done} 笔账单</span>
      {openLedger && <button type="button" className="primary-button" onClick={openLedger}>查看明细</button>}
    </div>}
    {ready && <>
      <details className="card budget-card import-mapping" key={sources.map(row => row.filename).join('|')} open={review.missing || undefined}>
        <summary>核对表格列</summary>
        {columnGroups.map(source => <ColumnMapping key={fieldKey(source)} source={source} data={data}
          label={columnGroups.length > 1 ? source.filename : undefined} busy={task.busy} change={changes => update(source, changes)} />)}
      </details>
      {!!review.categories.length && <section className="card budget-card import-categories">
        <div className="section-heading"><h2 className="binder-heading">整理分类</h2></div>
        {pending.map(categoryEditor)}
        {!!matched.length && <details className="import-mapping">
          <summary>查看已匹配分类</summary>
          {matched.map(categoryEditor)}
        </details>}
      </section>}
      <section className="card budget-card">
        <div className="section-heading"><h2 className="binder-heading">导入预览</h2></div>
        {review.missing ? <p className="quiet-row">请先核对日期、金额和收支类型</p> : <>
          <p className="quiet-row" role="status">可导入 {available} 笔
            {review.crossFileDuplicates > 0 && ' · 已合并跨文件重复 ' + review.crossFileDuplicates + ' 笔'}
            {duplicates > 0 && ' · 账本已有 ' + duplicates + ' 笔'}
            {review.errors.length > 0 && ' · 错误 ' + review.errors.length + ' 行'}
          </p>
          {duplicates > 0 && <label className="check-field import-duplicates">
            <input type="checkbox" checked={includeDuplicates} disabled={task.busy}
              onChange={event => setIncludeDuplicates(event.currentTarget.checked)} />一并导入 {duplicates} 笔疑似重复账单
          </label>}
          {review.errors.length > 0 && <details className="import-errors">
            <summary>查看错误行</summary>
            {(showAllErrors ? review.errors : review.errors.slice(0, 10)).map((row, index) =>
              <p key={index}>{row.filename} · 第 {row.line} 行 · {row.error}</p>)}
            {!showAllErrors && review.errors.length > 10 && <button type="button" className="secondary-button" onClick={() => setAllErrors(true)}>显示全部错误</button>}
          </details>}
          <div className="import-preview">
            {review.entries.slice(0, limit).map((row, index) => <div className="asset-row" key={index}>
              <span className="row-copy"><strong>{row.bill.date} · {row.categoryName}</strong>
                {row.bill.note && <small>{row.bill.note}</small>}
                {row.duplicate && <small>账本已有</small>}
              </span>
              <strong className={'row-money ' + row.bill.type}>{row.bill.type === 'income' ? '+' : '−'}{money(row.bill.amountFen)}</strong>
            </div>)}
            {review.entries.length > limit && <button type="button" className="secondary-button" onClick={() => setLimit(value => value + 40)}>显示更多</button>}
          </div>
          {task.error && <p className="form-error" role="alert">{task.error}</p>}
          {available > 0 && <button type="button" className="primary-button import-submit" disabled={task.busy || fileTask.busy || !categoriesValid}
            onClick={() => void task.run(async () => {
              const count = await repository.importBills(review.entries.filter(row => !row.duplicate || includeDuplicates))
              setDone(count)
            })}>{task.busy ? '正在导入…' : '导入 ' + available + ' 笔账单'}</button>}
        </>}
      </section>
    </>}
  </>
}

function CategoryMapping({ category, data, busy, change }: {
  category: CsvCategory; data: Snapshot; busy: boolean; change: (value: CsvCategoryChoice) => void
}) {
  const { type, name, count, choice, error } = category
  return <div className="import-category">
    <span className="row-copy"><strong>{name || '未填写分类'}</strong><small>{billTypeLabels[type]} · {count} 笔</small></span>
    <Select value={'categoryId' in choice ? choice.categoryId : ''} aria-label={(name || '未填写分类') + ' 分类去向'} disabled={busy}
      onChange={event => change(event.currentTarget.value ? { categoryId: event.currentTarget.value } : { newName: name })}>
      <option value="">新建分类</option>
      {data.categories.filter(row => row.type === type).map(row => <option key={row.id} value={row.id}>归入 {row.name}</option>)}
    </Select>
    {'newName' in choice && <input aria-label={(name || '未填写分类') + ' 新分类名称'} value={choice.newName} placeholder="新分类名称"
      disabled={busy} maxLength={32} onChange={event => change({ newName: event.currentTarget.value })} />}
    {error && <small className="form-error">{error}</small>}
  </div>
}

function ColumnMapping({ source, label, data, busy, change }: {
  source: CsvSource; label?: string; data: Snapshot; busy: boolean; change: (changes: Partial<CsvMapping>) => void
}) {
  const { mapping, document } = source
  return <div className="field-grid import-column-grid">
    {label && <strong className="full-field">{label}</strong>}
    {(Object.keys(fields) as Column[]).filter(key => key !== 'type' || mapping.typeMode === 'column').map(key =>
      <label className="field" key={key}>{fields[key]}{['date', 'amount', 'type'].includes(key) && '（必选）'}
        <Select value={mapping.columns[key] ?? ''} disabled={busy} onChange={event => {
          const value = event.currentTarget.value
          change({ columns: { ...mapping.columns, [key]: value === '' ? null : Number(value) } })
        }}>
          <option value="">未选择</option>
          {document.headers.map((header, index) => <option key={index} value={index}>{index + 1}. {header}</option>)}
        </Select>
      </label>)}
    <label className="field">收支识别<Select value={mapping.typeMode} disabled={busy}
      onChange={event => change({ typeMode: event.currentTarget.value as CsvMapping['typeMode'] })}>
      <option value="column">读取类型列</option><option value="signed">负数支出，正数收入</option>
      <option value="expense">全为支出</option><option value="income">全为收入</option>
    </Select></label>
    <label className="field">日期顺序<Select value={mapping.dateOrder} disabled={busy}
      onChange={event => change({ dateOrder: event.currentTarget.value as CsvMapping['dateOrder'] })}>
      <option value="ymd">年/月/日</option><option value="dmy">日/月/年</option><option value="mdy">月/日/年</option>
    </Select></label>
    {mapping.typeMode === 'column' && <>
      <label className="field">自定义支出值<input value={mapping.expenseValue} placeholder="选填" disabled={busy}
        onChange={event => change({ expenseValue: event.currentTarget.value })} /></label>
      <label className="field">自定义收入值<input value={mapping.incomeValue} placeholder="选填" disabled={busy}
        onChange={event => change({ incomeValue: event.currentTarget.value })} /></label>
    </>}
    <label className="field">缺少分类的支出<Select value={mapping.expenseCategory} disabled={busy}
      onChange={event => change({ expenseCategory: event.currentTarget.value })}>
      {data.categories.filter(row => row.type === 'expense').map(row => <option key={row.id} value={row.id}>{row.name}</option>)}
    </Select></label>
    <label className="field">缺少分类的收入<Select value={mapping.incomeCategory} disabled={busy}
      onChange={event => change({ incomeCategory: event.currentTarget.value })}>
      {data.categories.filter(row => row.type === 'income').map(row => <option key={row.id} value={row.id}>{row.name}</option>)}
    </Select></label>
    <label className="field full-field">默认账户<Select value={mapping.defaultAccountId} disabled={busy}
      onChange={event => change({ defaultAccountId: event.currentTarget.value })}>
      {data.accounts.filter(row => !row.disabled).map(row => <option key={row.id} value={row.id}>{row.name}</option>)}
    </Select></label>
  </div>
}
