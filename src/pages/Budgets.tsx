import { useDisplayMoney } from '../native/preferences'
import { useMemo, useState } from 'react'
import { budgetPace, budgetsForMonth, budgetUsage, dailyAllowance, monthlySpending } from '../data/budgets'
import { daysInMonth, inputAmount, monthLabel, parseAmount } from '../data/format'
import type { Bill, BookData, Budget } from '../data/model'
import { DialogPresence } from '../ui/animation'
import { CategoryBills } from '../ui/CategoryBills'
import { Confirm, Empty, Sheet, useAction } from '../ui/controls'
import { Select } from '../ui/OptionPicker'
import { CategoryBadge, Icon } from '../ui/icons'
import { MonthToolbar } from '../ui/p4'
import { useRepository } from '../ui/RepositoryProvider'
import { useBillsInRange } from '../ui/use-bills'

export function Budgets({ data, bills: sharedBills, today, month, onMonth, back, notify, editBill }: {
  data: BookData; bills?: Bill[]; today: string; month: string; onMonth: (value: string) => void; back: () => void
  notify: (value: string) => void; editBill: (bill: Bill) => void
}) {
  const { compactMoney } = useDisplayMoney()
  const [editing, setEditing] = useState<Budget | 'total' | 'category' | null>(null)
  const [detailId, setDetailId] = useState<string>()
  const monthBills = useBillsInRange(month + '-01', month + '-31', !sharedBills, sharedBills)
  const rows = budgetsForMonth(data.budgets, month)
  const spending = useMemo(() => monthlySpending(monthBills, month), [monthBills, month])
  const pace = month === today.slice(0, 7) ? budgetPace(today) : undefined
  const total = rows.find(row => !row.categoryId)
  const categories = data.categories.filter(row => row.type === 'expense')
  const canAddCategory = categories.some(row => !row.disabled && !rows.some(budget => budget.categoryId === row.id))
  const categoryBudgets = categories.flatMap(category => {
    const budget = rows.find(row => row.categoryId === category.id)
    return budget ? [{ category, budget, usage: budgetUsage(budget, spending, pace?.percent) }] : []
  }).sort((a, b) => Number(b.usage.over) - Number(a.usage.over) || b.usage.rate - a.usage.rate)
  const usage = total && budgetUsage(total, spending, pace?.percent)
  const amount = usage ? (usage.over ? -usage.remaining : usage.remaining) : spending.get('') ?? 0n
  const [integer, decimal] = compactMoney(amount).split('.')
  const detail = categoryBudgets.find(row => row.category.id === detailId)
  const detailBills = useMemo(
    () => detail ? monthBills.filter(bill => bill.type === 'expense' && !bill.excludeBudget && bill.categoryId === detailId) : [],
    [detail, detailId, monthBills],
  )

  return <div className="budgets-page">
    <MonthToolbar month={month} onMonth={onMonth} back={back}>
      {total && <button type="button" className="icon-button" aria-label="编辑月度总预算"
        onClick={() => setEditing(total)}><Icon name="edit" size={21} /></button>}
    </MonthToolbar>
    <section className="budget-total" data-over={usage?.over} aria-label="月度总预算">
      <h2 className="binder-heading">{usage ? usage.over ? '已超出' : '剩余预算' : '计入预算'}</h2>
      <strong className="budget-amount" data-long={integer.length > 8}>
        {integer}{decimal && <small>.{decimal}</small>}
      </strong>
      {usage ? <>
        <BudgetUsage usage={usage} progress={pace?.percent} />
        {pace && <div className="budget-daily">
          {!usage.over && <span>日均可花 <strong>{compactMoney(dailyAllowance(usage.remaining, today))}</strong></span>}
          <span>剩余 {pace.daysLeft} 天</span>
        </div>}
      </> : <button className="primary-button" type="button" onClick={() => setEditing('total')}>设置月度预算</button>}
    </section>
    <section className="budget-list" aria-label="分类预算">
      <div className="binder-section-heading">
        <h2 className="binder-heading">分类预算</h2>
        {canAddCategory && <button className="icon-button budget-add" type="button"
          aria-label="新增分类预算" onClick={() => setEditing('category')}><Icon name="plus" size={22} /></button>}
      </div>
      {categoryBudgets.length ? categoryBudgets.map(({ category, budget, usage }) =>
        <div className="budget-category" key={budget.id} data-over={usage.over}>
          <button className="budget-category-main" type="button" onClick={() => setDetailId(category.id)}>
            <span className="budget-category-title">
              <CategoryBadge category={category} size={32} />{category.name}
              <strong>{usage.over ? '超出' : '剩余'} {compactMoney(usage.over ? -usage.remaining : usage.remaining)}</strong>
            </span>
            <BudgetUsage usage={usage} />
          </button>
          <button className="budget-category-edit" type="button" aria-label={'编辑' + category.name + '预算'}
            onClick={() => setEditing(budget)}><Icon name="edit" size={18} /></button>
        </div>) : <div className="card">
          <Empty art="budget" title="还没有分类预算"
            action={canAddCategory ? { label: '点小电视新增分类预算', run: () => setEditing('category') } : undefined} />
        </div>}
    </section>
    <DialogPresence>{editing && <BudgetEditor key="budget" data={data} month={month} mode={editing} close={() => setEditing(null)} notify={notify} />}</DialogPresence>
    <DialogPresence>{detail && <CategoryBills budget category={{
      key: detail.category.id, category: detail.category, name: detail.category.name, amountFen: detail.usage.used,
      bills: detailBills, percentage: detail.usage.rate,
    }} categories={new Map([[detail.category.id, detail.category]])}
      period={{ key: month, label: monthLabel(month), start: month + '-01', end: month + '-' + daysInMonth(month) }}
      granularity="month" type="expense" endMonth={month}
      allowance={pace && !detail.usage.over ? dailyAllowance(detail.usage.remaining, today) : undefined}
      close={() => setDetailId(undefined)} editBill={editBill} />}</DialogPresence>
  </div>
}

export function BudgetUsage({ usage, progress }: { usage: ReturnType<typeof budgetUsage>; progress?: number }) {
  const { compactMoney } = useDisplayMoney()
  const { limit, used, rate, over } = usage
  const fill = Math.min(100, rate)
  return <span className="budget-usage" data-warning={usage.warning || undefined}>
    {progress !== undefined && <span className="budget-today" style={{ left: `clamp(15px, ${progress}%, 100% - 15px)` }}>今日</span>}
    <span className="budget-progress" role="progressbar" aria-label="预算使用率"
      aria-valuemin={0} aria-valuemax={100} aria-valuenow={fill} aria-valuetext={(over ? '超预算，' : '') + '已用 ' + rate + '%'}>
      <span style={{ transform: 'scaleX(' + fill / 100 + ')' }} />
      {progress !== undefined && <i style={{ left: progress + '%' }} />}
    </span>
    <span className="budget-numbers"><span>已用 {compactMoney(used)} / {compactMoney(limit)}</span><b>{rate}%</b></span>
  </span>
}

function BudgetEditor({ data, month, mode, close, notify }: {
  data: BookData; month: string; mode: Budget | 'total' | 'category'; close: () => void; notify: (value: string) => void
}) {
  const repository = useRepository()
  const budget = typeof mode === 'object' ? mode : undefined
  const [categoryId, setCategoryId] = useState(budget?.categoryId ?? '')
  const [amount, setAmount] = useState(budget ? inputAmount(budget.amountFen) : '')
  const [onlyMonth, setOnlyMonth] = useState(!!budget)
  const [confirm, setConfirm] = useState(false)
  const task = useAction()
  const active = budgetsForMonth(data.budgets, month)
  const name = (data.categories.find(row => row.id === categoryId)?.name ?? '总') + '预算'
  const options = data.categories.filter(row => !row.disabled && row.type === 'expense'
    && !active.some(budget => budget.categoryId === row.id))
  return <>
    <Sheet title={budget ? '编辑' + name : mode === 'total' ? '设置月度总预算' : '设置分类预算'} close={close} compact busy={task.busy}>
      <form className="sheet-form" onSubmit={event => {
        event.preventDefault()
        void task.run(async () => {
          const amountFen = parseAmount(amount)
          if (!amountFen) throw new Error('请输入大于 0 的预算金额')
          if (mode === 'category' && !categoryId) throw new Error('请选择分类')
          await repository.saveBudget({ month, categoryId, amountFen }, onlyMonth)
          close()
          notify(onlyMonth ? '已调整 ' + monthLabel(month) + '预算' : '从 ' + monthLabel(month) + ' 起每月沿用')
        })
      }}>
        <div className="sheet-scroll field-grid">
          {mode === 'category' && <label className="field full-field">分类<Select value={categoryId} onChange={event => setCategoryId(event.currentTarget.value)} required>
            <option value="">选择分类</option>{options.map(row => <option key={row.id} value={row.id}>{row.name}</option>)}
          </Select></label>}
          <label className="field full-field">预算金额（元）<input required inputMode="decimal" value={amount}
            onChange={event => setAmount(event.currentTarget.value)} /></label>
          <div className="segmented full-field budget-scope" role="group" aria-label="预算生效范围">
            <button type="button" aria-pressed={onlyMonth} onClick={() => setOnlyMonth(true)}>仅 {Number(month.slice(5))} 月</button>
            <button type="button" aria-pressed={!onlyMonth} onClick={() => setOnlyMonth(false)}>从 {Number(month.slice(5))} 月起每月</button>
          </div>
          {task.error && <p className="form-error full-field" role="alert">{task.error}</p>}
        </div>
        <footer className="sheet-footer">
          {budget && <button type="button" className="icon-button danger-text" aria-label="删除预算" onClick={() => setConfirm(true)}><Icon name="delete" size={20} /></button>}
          <button type="submit" className="primary-button" disabled={task.busy}>{task.busy ? '保存中…' : '保存预算'}</button>
        </footer>
      </form>
    </Sheet>
    <DialogPresence>{confirm && budget && <Confirm key="budget-delete" title={'删除' + name + '？'}
      description={'将删除 ' + monthLabel(month) + (onlyMonth ? ' 的' : ' 及以后各月的') + name + '，已记账单保留。'}
      actionLabel="删除预算" close={() => setConfirm(false)} action={async () => { await repository.deleteBudget(budget.id, month, onlyMonth); close(); notify('预算已删除') }} />}</DialogPresence>
  </>
}
