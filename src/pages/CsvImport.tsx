import { Icon } from '../ui/icons'
import { useMemo, useState } from 'react'
import type { ChangeEvent } from 'react'
import { decodeCsv, initialMapping, parseCsv, reviewCsv } from '../data/csv'
import type { CsvDocument, CsvMapping } from '../data/csv'
import { money } from '../data/format'
import { billTypeLabels } from '../data/model'
import type { Snapshot } from '../data/model'
import { Select, SubHeader, useAction } from '../ui/controls'
import { useRepository } from '../ui/RepositoryProvider'

const fields = { date: '日期', amount: '金额', type: '收支类型', category: '分类', account: '账户', note: '备注' } as const
type Column = keyof typeof fields

export function CsvImport({ data, back, notify }: { data: Snapshot; back: () => void; notify: (value: string) => void }) {
  const repository = useRepository()
  const [selected, setSelected] = useState<{ filename: string; document: CsvDocument }>()
  const [mapping, setMapping] = useState<CsvMapping>()
  const [acceptedDuplicates, setAcceptedDuplicates] = useState<number[]>([])
  const [limit, setLimit] = useState(12)
  const [showAllErrors, setAllErrors] = useState(false)
  const [done, setDone] = useState<number>()
  const fileTask = useAction()
  const task = useAction()
  const review = useMemo(() => selected && mapping && reviewCsv(selected.document, mapping, data), [selected, mapping, data])
  const duplicateLines = review?.entries.filter(row => row.duplicate).map(row => row.line) ?? []
  const duplicates = duplicateLines.length
  const acceptedSet = new Set(acceptedDuplicates)
  const includeDuplicates = duplicates > 0 && duplicateLines.every(line => acceptedSet.has(line))
  const available = (review?.entries.length ?? 0) - (includeDuplicates ? 0 : duplicates)

  function choose(event: ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0]
    event.currentTarget.value = ''
    if (!file) return
    void fileTask.run(async () => {
      task.clearError()
      setSelected(undefined)
      setMapping(undefined)
      setDone(undefined)
      const document = parseCsv(decodeCsv(await file.arrayBuffer()))
      setSelected({ filename: file.name, document })
      setMapping(initialMapping(document, data))
      setAcceptedDuplicates([])
      setLimit(12)
      setAllErrors(false)
    })
  }

  function update(changes: Partial<CsvMapping>) {
    task.clearError()
    setMapping(value => value && { ...value, ...changes })
    setAcceptedDuplicates([])
  }

  return <>
    <SubHeader title="导入 CSV 账单" back={back} backLabel="数据备份" />
    <section className="card budget-card import-file">
      <span className="record-icon"><Icon name="csv" size={20} /></span>
      <span className="row-copy"><strong>{fileTask.busy ? '正在读取文件…' : selected?.filename ?? '选择账单文件'}</strong>
        <small>{selected ? selected.document.rows.length + ' 行数据' : 'CSV 首行填写列名'}</small>
      </span>
      <label className="secondary-button upload-field"><Icon name="upload" size={16} />{selected ? '更换' : '选文件'}
        <input type="file" aria-label="选择 CSV 文件" accept=".csv,.tsv,text/csv,text/tab-separated-values" onChange={choose} disabled={task.busy || fileTask.busy} />
      </label>
    </section>
    {fileTask.error && <p className="form-error" role="alert">{fileTask.error}</p>}
    {done !== undefined && <div className="card budget-card import-success" role="status"><Icon name="check-circle" size={20} />已导入 {done} 笔账单</div>}
    {selected && mapping && done === undefined && <>
      <section className="card budget-card">
        <div className="section-heading"><h2>字段映射</h2></div>
        <div className="field-grid">
          {(Object.keys(fields) as Column[]).filter(key => key !== 'type' || mapping.typeMode === 'column').map(key => (
            <label className="field" key={key}>{fields[key]}{['date', 'amount', 'type'].includes(key) && '（必选）'}
              <Select value={mapping.columns[key] ?? ''} disabled={task.busy} onChange={event => {
                const value = event.currentTarget.value
                update({ columns: { ...mapping.columns, [key]: value === '' ? null : Number(value) } })
              }}>
                <option value="">未选择</option>
                {selected.document.headers.map((header, index) => <option key={index} value={index}>{index + 1}. {header}</option>)}
              </Select>
            </label>
          ))}
          <label className="field">收支识别<Select value={mapping.typeMode} disabled={task.busy}
            onChange={event => update({ typeMode: event.currentTarget.value as CsvMapping['typeMode'] })}>
            <option value="column">读取类型列</option><option value="signed">负数支出，正数收入</option>
            <option value="expense">全为支出</option><option value="income">全为收入</option>
          </Select></label>
          <label className="field">日期顺序<Select value={mapping.dateOrder} disabled={task.busy}
            onChange={event => update({ dateOrder: event.currentTarget.value as CsvMapping['dateOrder'] })}>
            <option value="ymd">年/月/日</option><option value="dmy">日/月/年</option><option value="mdy">月/日/年</option>
          </Select></label>
          {mapping.typeMode === 'column' && <>
            <label className="field">自定义支出值<input value={mapping.expenseValue} placeholder="选填" disabled={task.busy}
              onChange={event => update({ expenseValue: event.currentTarget.value })} /></label>
            <label className="field">自定义收入值<input value={mapping.incomeValue} placeholder="选填" disabled={task.busy}
              onChange={event => update({ incomeValue: event.currentTarget.value })} /></label>
          </>}
          <label className="field">备用支出分类<Select value={mapping.expenseCategory} disabled={task.busy}
            onChange={event => update({ expenseCategory: event.currentTarget.value })}>
            {data.categories.filter(row => row.type === 'expense').map(row => <option key={row.id} value={row.id}>{row.name}</option>)}
          </Select></label>
          <label className="field">备用收入分类<Select value={mapping.incomeCategory} disabled={task.busy}
            onChange={event => update({ incomeCategory: event.currentTarget.value })}>
            {data.categories.filter(row => row.type === 'income').map(row => <option key={row.id} value={row.id}>{row.name}</option>)}
          </Select></label>
          <label className="field full-field">备用账户<Select value={mapping.defaultAccountId} disabled={task.busy}
            onChange={event => update({ defaultAccountId: event.currentTarget.value })}>
            {data.accounts.filter(row => !row.disabled).map(row => <option key={row.id} value={row.id}>{row.name}</option>)}
          </Select></label>
        </div>
      </section>
      {review && <section className="card budget-card">
        <div className="section-heading"><h2>导入预览</h2></div>
        {review.missing ? <p className="quiet-row">选好必填字段后即可预览</p> : <>
          <p className="quiet-row">可导入 {available} 笔 · 疑似重复 {duplicates} 笔 · 错误 {review.errors.length} 行</p>
          {!!duplicates && <label className="check-field import-duplicates">
            <input type="checkbox" checked={includeDuplicates} disabled={task.busy}
              onChange={event => setAcceptedDuplicates(event.currentTarget.checked ? duplicateLines : [])} />一并导入 {duplicates} 笔疑似重复账单
          </label>}
          {!!review.errors.length && <details className="import-errors" open>
            <summary>错误行</summary>
            {(showAllErrors ? review.errors : review.errors.slice(0, 10)).map(row =>
              <p key={row.line}>第 {row.line} 行 · {row.error}</p>)}
            {!showAllErrors && review.errors.length > 10 && <button type="button" className="secondary-button" onClick={() => setAllErrors(true)}>显示全部错误</button>}
          </details>}
          <div className="import-preview">
            {[...review.entries].sort((a, b) => Number(b.duplicate) - Number(a.duplicate) || a.line - b.line).slice(0, limit).map(row => {
              const category = data.categories.find(item => item.id === row.bill.categoryId)?.name
              const account = data.accounts.find(item => item.id === row.bill.accountId)?.name
              return <div className="asset-row" key={row.line}>
                <span className="row-copy"><strong>{row.bill.date} · {category}</strong>
                  <small>{'第 ' + row.line + ' 行 · ' + [account, row.bill.note, row.note].filter(Boolean).join(' · ')}</small>
                  {row.duplicate && <small className="danger-text">疑似重复</small>}
                </span>
                <strong className="row-money">{billTypeLabels[row.bill.type]} {money(row.bill.amountFen)}</strong>
              </div>
            })}
            {review.entries.length > limit && <button type="button" className="secondary-button" onClick={() => setLimit(value => value + 40)}>显示更多</button>}
          </div>
          {task.error && <p className="form-error" role="alert">{task.error}</p>}
          {!!available && <button type="button" className="primary-button import-submit" disabled={task.busy}
            onClick={() => void task.run(async () => {
              const rows = review.entries.filter(row => !row.duplicate || includeDuplicates)
                .map(row => ({ bill: row.bill, duplicateAccepted: row.duplicate && includeDuplicates }))
              const imported = await repository.importBills(rows)
              setDone(imported)
              notify('已导入 ' + imported + ' 笔账单')
            })}>{task.busy ? '导入中…' : '确认导入 ' + available + ' 笔'}</button>}
        </>}
      </section>}
    </>}
  </>
}
