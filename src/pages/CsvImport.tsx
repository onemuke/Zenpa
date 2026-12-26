import '../styles/csv-import.css'
import { Capacitor } from '@capacitor/core'
import { useMemo, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { csvMappingIssue, csvTemplate, decodeCsv, initialMapping, parseCsv, reviewCsvBatch, summarizeCsv } from '../data/csv'
import type { CsvCategory, CsvCategoryChoice, CsvMapping, CsvPreview, CsvSource } from '../data/csv'
import { monthLabel } from '../data/format'
import { billTypeLabels } from '../data/model'
import type { Bill, BookData } from '../data/model'
import { useBackHandler } from '../native/back-stack'
import { exportTextFile } from '../native/file-export'
import { useDisplayMoney } from '../native/preferences'
import { DialogPresence } from '../ui/animation'
import { Empty, Sheet, SubHeader, useAction } from '../ui/controls'
import { Select } from '../ui/OptionPicker'
import { CategoryBadge, Icon } from '../ui/icons'
import { useRepository } from '../ui/RepositoryProvider'

const fields = { date: '日期', amount: '金额', type: '收支类型', category: '分类', note: '备注' } as const
type Column = keyof typeof fields
const fieldKey = (source: CsvSource) => JSON.stringify(source.document.headers)
const panels = {
  guide: '格式要求', columns: '核对表格列', categories: '整理分类',
  duplicates: '重复账单', errors: '异常记录', bills: '账单预览',
}
type Panel = keyof typeof panels
type Summary = ReturnType<typeof summarizeCsv>
type Receipt = { summary: Summary; skipped: number; errors: number; files: number }
const countText = (count: number) => count.toLocaleString('zh-CN') + ' 笔'

export function CsvImport({ data, back, openMonth, notify }: {
  data: BookData; back: () => void; openMonth: (month: string) => void; notify: (value: string) => void
}) {
  const repository = useRepository()
  const input = useRef<HTMLInputElement>(null)
  const [sources, setSources] = useState<CsvSource[]>([])
  const [existingBills, setExistingBills] = useState<Bill[]>([])
  const [choices, setChoices] = useState<Record<string, CsvCategoryChoice>>({})
  const [includeDuplicates, setIncludeDuplicates] = useState(false)
  const [panel, setPanel] = useState<Panel>()
  const [dragging, setDragging] = useState(false)
  const [done, setDone] = useState<Receipt>()
  const fileTask = useAction()
  const task = useAction()
  const busy = task.busy || fileTask.busy
  const review = useMemo(
    () => reviewCsvBatch(sources, { ...data, bills: existingBills }, choices),
    [sources, data, existingBills, choices],
  )
  const columnGroups = new Map<string, CsvSource[]>()
  for (const source of sources) {
    const key = fieldKey(source)
    const group = columnGroups.get(key)
    if (group) group.push(source)
    else columnGroups.set(key, [source])
  }
  const totalRows = sources.reduce((total, source) => total + source.document.rows.length, 0)
  const localDuplicates = review.entries.filter(row => row.duplicate)
  const duplicates = review.crossFileDuplicates + localDuplicates.length
  const skipped = review.crossFileDuplicates + (includeDuplicates ? 0 : localDuplicates.length)
  const selected = useMemo(() => includeDuplicates ? review.entries : review.entries.filter(row => !row.duplicate),
    [review, includeDuplicates])
  const summary = useMemo(() => summarizeCsv(selected), [selected])
  const pending = review.categories.filter(category => !category.matchedId)
  const matched = review.categories.filter(category => category.matchedId)
  const categoryError = review.categories.some(category => category.error)
  const issue = review.missing ? 'columns' : categoryError ? 'categories' : undefined
  const pick = () => input.current?.click()
  const close = () => setPanel(undefined)

  function reset() {
    setSources([])
    setExistingBills([])
    setChoices({})
    setIncludeDuplicates(false)
    setDone(undefined)
    fileTask.clearError()
    task.clearError()
    window.scrollTo(0, 0)
  }

  function goBack() {
    if (busy) return
    if (sources.length) reset()
    else back()
  }
  useBackHandler(true, () => panel ? false : goBack())

  function choose(files: File[]) {
    if (!files.length || busy) return
    reset()
    void fileTask.run(async () => {
      const ordered = [...files].sort((a, b) => a.name.localeCompare(b.name, 'zh-CN', { numeric: true }))
      const [picked, snapshot] = await Promise.all([
        Promise.all(ordered.map(async file => {
          try {
            if (/\.xlsx?$/i.test(file.name)) throw new Error('请先将 Excel 表格另存为 CSV 文件')
            const document = parseCsv(decodeCsv(await file.arrayBuffer()))
            return { filename: file.name, document, mapping: initialMapping(document, data) }
          } catch (error) {
            throw new Error(file.name + ' · ' + (error instanceof Error ? error.message : '读取失败'))
          }
        })),
        repository.readSnapshot(),
      ])
      setExistingBills(snapshot.bills)
      setSources(picked)
      if (picked.some(source => csvMappingIssue(source.mapping))) setPanel('columns')
    })
  }

  function update(source: CsvSource, changes: Partial<CsvMapping>) {
    task.clearError()
    setIncludeDuplicates(false)
    setSources(current => current.map(row => fieldKey(row) === fieldKey(source) ? { ...row, mapping: { ...row.mapping, ...changes } } : row))
  }

  function categoryEditor(category: CsvCategory) {
    return <CategoryMapping key={category.key} category={category} data={data} busy={busy}
      change={choice => {
        task.clearError()
        setIncludeDuplicates(false)
        setChoices(current => ({ ...current, [category.key]: choice }))
      }} />
  }

  function submit() {
    if (busy || issue || !selected.length) return
    void task.run(async () => {
      await repository.importBills(selected)
      setDone({ summary, skipped, errors: review.errors.length, files: sources.length })
      setSources([])
      setExistingBills([])
      window.scrollTo(0, 0)
    })
  }

  if (done) return <ImportResult result={done} back={back} reset={reset} openMonth={openMonth} />

  return <>
    <SubHeader title={sources.length ? '导入预览' : '导入账单'} back={goBack} backLabel={sources.length ? '导入账单' : '数据管理'} />
    <input type="file" multiple hidden ref={input} aria-label="选择账单文件"
      accept={Capacitor.isNativePlatform() ? undefined : '.csv,.tsv,text/csv,text/tab-separated-values,text/plain'}
      onChange={event => { choose([...(event.currentTarget.files ?? [])]); event.currentTarget.value = '' }} disabled={busy} />
    <section className="card import-file" data-dragging={dragging || undefined}
      onDragOver={event => { if (event.dataTransfer.types.includes('Files')) { event.preventDefault(); setDragging(true) } }}
      onDragLeave={event => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDragging(false) }}
      onDrop={event => { event.preventDefault(); setDragging(false); choose([...event.dataTransfer.files]) }}>
      {sources.length ? <>
        <div className="import-files">
          <Icon name="csv" size={24} />
          <span className="row-copy"><strong>{sources.length === 1 ? sources[0].filename : sources.length + ' 份账单文件'}</strong>
            <small>共 {totalRows.toLocaleString('zh-CN')} 行</small></span>
          <button type="button" onClick={pick} disabled={busy}>更换</button>
        </div>
        {issue ? <p className="form-error" role="alert">{review.missing ? '核对表格列后即可预览' : '请先修正分类名称或归属'}</p>
          : <Totals summary={summary} />}
      </> : <Empty art="payment" size={126} title="导入历史账单" hint="支持 CSV、TSV 文件，可多选"
        action={{ label: '点小电视选择账单', run: pick }}>
        <button className="primary-button" type="button" onClick={pick} disabled={busy}>
          <Icon name="upload" />{fileTask.busy ? '正在读取文件…' : dragging ? '松开导入预览' : '选择账单文件'}
        </button>
      </Empty>}
    </section>
    {fileTask.error && <p className="form-error" role="alert">{fileTask.error}</p>}
    {!sources.length ? <section className="card profile-menu">
      <h2 className="manage-label">导入格式</h2>
      <button className="record-row" type="button" disabled={busy} onClick={() => void task.run(async () =>
        notify(await exportTextFile('钱波-账单导入模板.csv', csvTemplate, 'text/csv;charset=utf-8', '保存或分享账单导入模板')))}>
        <span className="record-icon"><Icon name="csv" /></span>
        <span className="row-copy"><strong>下载标准模板</strong><small>CSV 空白表格</small></span>
        <Icon name="download" />
      </button>
      <button className="record-row" type="button" disabled={busy} onClick={() => setPanel('guide')}>
        <span className="record-icon"><Icon name="book" /></span>
        <span className="row-copy"><strong>查看格式要求</strong></span><Icon name="caret-right" size={16} />
      </button>
    </section> : <>
      <section className="card import-checks" inert={busy}>
        <h2 className="manage-label">导入检查</h2>
        <Check label="表格格式" status={review.missing ? '待核对' : '已识别'} warning={review.missing} open={() => setPanel('columns')} />
        {!review.missing && <>
          <Check label="分类整理" warning={categoryError} open={review.categories.length ? () => setPanel('categories') : undefined}
            status={categoryError ? '待修改' : summary.added ? '将新建 ' + summary.added + ' 个' : review.categories.length ? '已匹配' : '无分类'} />
          {!categoryError && <Check label="重复账单" open={duplicates ? () => setPanel('duplicates') : undefined}
            warning={duplicates > skipped} status={duplicates > skipped ? '仍导入 ' + countText(duplicates - skipped) : duplicates ? '跳过 ' + countText(skipped) : '无重复'} />}
          <Check label="异常记录" warning={!!review.errors.length} open={review.errors.length ? () => setPanel('errors') : undefined}
            status={review.errors.length ? '跳过 ' + review.errors.length + ' 行' : '无异常'} />
        </>}
      </section>
      {!issue && (selected.length ? <section className="card import-preview">
        <div className="manage-label"><h2>账单预览</h2>
          <button type="button" disabled={busy} onClick={() => setPanel('bills')}>查看全部<Icon name="caret-right" size={15} /></button>
        </div>
        <BillRows rows={selected.slice(0, 3)} data={data} />
      </section> : <p className="card import-none" role="status">
        {localDuplicates.length && !review.errors.length ? '这些账单已在账本中，无需重复导入' : '暂无可导入的账单，请核对表格'}
      </p>)}
      {(issue || selected.length > 0) && <footer className="import-submit">
        {task.error && <p className="form-error" role="alert">{task.error}</p>}
        <button type="button" className="primary-button" disabled={busy} onClick={() => issue ? setPanel(issue) : submit()}>
          {task.busy ? '正在导入…' : issue ? panels[issue] : '确认导入 ' + countText(selected.length)}
        </button>
      </footer>}
    </>}
    {!sources.length && task.error && <p className="form-error" role="alert">{task.error}</p>}
    <DialogPresence>{panel && <Sheet key={panel} title={panels[panel]} close={close}>
      <div className="sheet-scroll import-sheet">
        {panel === 'guide' && <FormatGuide />}
        {panel === 'columns' && [...columnGroups].map(([key, group]) => <ColumnMapping key={key} source={group[0]} data={data}
          label={sources.length > 1 ? group.map(source => source.filename).join('、') : undefined}
          busy={busy} change={changes => update(group[0], changes)} />)}
        {panel === 'categories' && <>
          {pending.map(categoryEditor)}
          {!!matched.length && <details className="import-mapping" open={!pending.length || matched.some(row => row.error) || undefined}>
            <summary>已匹配分类 · {matched.length} 个</summary>
            {matched.map(categoryEditor)}
          </details>}
        </>}
        {panel === 'duplicates' && <>
          {!!localDuplicates.length && <>
            <h3>账本已有 · {countText(localDuplicates.length)}</h3>
            <label className="check-field"><input type="checkbox" checked={includeDuplicates}
              onChange={event => { task.clearError(); setIncludeDuplicates(event.currentTarget.checked) }} />仍然导入这些账单</label>
            <BillRows rows={localDuplicates} data={data} detail />
          </>}
          {!!review.crossFileDuplicates && <>
            <h3>跨文件重复 · 已合并 {countText(review.crossFileDuplicates)}</h3>
            <BillRows rows={review.crossFileRows} data={data} detail />
          </>}
        </>}
        {panel === 'errors' && <>
          <h3>将跳过 {review.errors.length} 行</h3>
          <PagedRows rows={review.errors}>{(row, index) => <div className="import-error" key={index}>
            <strong>{row.error}</strong><small>{row.filename} · 第 {row.line} 行</small>
          </div>}</PagedRows>
        </>}
        {panel === 'bills' && <BillRows rows={selected} data={data} detail />}
      </div>
      {['columns', 'categories', 'duplicates'].includes(panel) && <footer className="sheet-footer">
        <button type="button" className="primary-button" onClick={close} disabled={panel === issue}>完成</button>
      </footer>}
    </Sheet>}</DialogPresence>
  </>
}

function FormatGuide() {
  return <div className="import-guide">
    <h3>首行填写表头，每行一笔账单</h3>
    <dl>
      <dt>日期</dt><dd>2026-12-01 或 2026年12月1日</dd>
      <dt>收支类型</dt><dd>支出或收入</dd>
      <dt>类别<small>选填</small></dt><dd>如餐饮、工资，留空默认归入其他</dd>
      <dt>账户<small>选填</small></dt><dd>仅兼容原表格，不导入账户</dd>
      <dt>金额</dt><dd>单位为元，非零，最多两位小数</dd>
      <dt>备注<small>选填</small></dt><dd>如午餐、月薪</dd>
    </dl>
    <h3>填写示例</h3>
    <p>2026-12-01,支出,餐饮,,18.50,午餐</p>
    <p>鲨鱼记账导出的 CSV 可直接选择。其他表格可按模板整理，保存为 CSV 或 TSV。</p>
  </div>
}

function Check({ label, status, warning, open }: { label: string; status: string; warning?: boolean; open?: () => void }) {
  const content = <>
    <Icon name={warning ? 'info' : 'check-circle'} size={19} />
    <strong>{label}</strong><span>{status}</span>{open && <Icon name="caret-right" size={15} />}
  </>
  return open ? <button type="button" className="import-check" data-warning={warning || undefined} onClick={open}>{content}</button>
    : <div className="import-check">{content}</div>
}

function Totals({ summary, done = false }: { summary: Summary; done?: boolean }) {
  const { compactMoney } = useDisplayMoney()
  const { first, last, count, expense, income } = summary
  return <div className="import-totals" role="status">
    <div>{done ? '已导入' : '可导入'} <strong>{count.toLocaleString('zh-CN')}</strong> 笔</div>
    {first && <p>{first}{first !== last && ' 至 ' + last}</p>}
    <dl>
      <div><dt>总支出</dt><dd>{compactMoney(expense)}</dd></div>
      <div><dt>总收入</dt><dd>{compactMoney(income)}</dd></div>
    </dl>
  </div>
}

function ImportResult({ result, back, reset, openMonth }: {
  result: Receipt; back: () => void; reset: () => void; openMonth: (month: string) => void
}) {
  const { compactMoney } = useDisplayMoney()
  const { files, summary, skipped, errors } = result
  return <>
    <SubHeader title="导入完成" back={back} backLabel="数据管理"
      action={<button className="secondary-button" type="button" onClick={reset}>继续导入</button>} />
    <section className="card import-file">
      <Totals summary={summary} done />
      <div className="import-receipt">
        <p>{files} 份文件 · 新建 {summary.added} 个分类</p>
        {(skipped > 0 || errors > 0) && <p>{[skipped && '跳过重复 ' + countText(skipped), errors && '跳过异常 ' + errors + ' 行'].filter(Boolean).join(' · ')}</p>}
      </div>
    </section>
    <section className="card profile-menu">
      <h2 className="manage-label">按月查看明细</h2>
      {summary.months.map(row => <button className="record-row import-month" type="button" key={row.month} onClick={() => openMonth(row.month)}>
        <span className="row-copy"><strong>{monthLabel(row.month)}</strong><small>{countText(row.count)}</small></span>
        <span>支出 {compactMoney(row.expense)}<br />收入 {compactMoney(row.income)}</span>
        <Icon name="caret-right" size={16} />
      </button>)}
    </section>
  </>
}

function PagedRows<T>({ rows, children }: { rows: T[]; children: (row: T, index: number) => ReactNode }) {
  const [limit, setLimit] = useState(40)
  return <>
    {rows.slice(0, limit).map(children)}
    {rows.length > limit && <button type="button" className="secondary-button" onClick={() => setLimit(value => value + 40)}>显示更多</button>}
  </>
}

function BillRows({ rows, data, detail }: { rows: CsvPreview[]; data: BookData; detail?: boolean }) {
  const { compactMoney } = useDisplayMoney()
  return <PagedRows rows={rows}>
    {({ bill, categoryName, filename, line }, index) => <div className="import-row" key={index}>
      <CategoryBadge category={data.categories.find(category => category.id === bill.categoryId)} type={bill.type} size={33} />
      <span className="row-copy"><strong>{categoryName}</strong>
        <small>{bill.date}{bill.note && ' · ' + bill.note}</small>
        {detail && <small>{filename} · 第 {line} 行</small>}
      </span>
      <strong className={'row-money ' + bill.type}>{bill.type === 'income' ? '+' : '−'}{compactMoney(bill.amountFen)}</strong>
    </div>}
  </PagedRows>
}

function CategoryMapping({ category, data, busy, change }: {
  category: CsvCategory; data: BookData; busy: boolean; change: (value: CsvCategoryChoice) => void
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
  source: CsvSource; label?: string; data: BookData; busy: boolean; change: (changes: Partial<CsvMapping>) => void
}) {
  const { mapping, document } = source
  const issue = csvMappingIssue(mapping)
  return <div className="field-grid import-column-grid">
    {label && <strong className="full-field">{label}</strong>}
    {issue && <p className="full-field form-error" role="alert">{issue}</p>}
    <label className="field full-field">收支识别<Select value={mapping.typeMode} disabled={busy}
      onChange={event => change({ typeMode: event.currentTarget.value as CsvMapping['typeMode'] })}>
      <option value="column">读取类型列</option><option value="signed">负数支出，正数收入</option>
      <option value="expense">全为支出</option><option value="income">全为收入</option>
    </Select></label>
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
  </div>
}
