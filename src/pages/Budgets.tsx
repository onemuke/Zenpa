import { DialogPresence } from '../ui/animation'
import { CategoryBadge, FeatureIcon, Icon } from '../ui/icons'
import { useState } from 'react'
import { budgetUsage, dailyAllowance, latestPriorBudgets, monthlySpending } from '../data/budgets'
import { inputAmount, money, monthLabel, parseAmount } from '../data/format'
import type { Budget, Snapshot } from '../data/model'
import { useRepository } from '../ui/RepositoryProvider'
import { Confirm, Empty, Select, Sheet, useAction } from '../ui/controls'
import { MonthToolbar } from '../ui/p4'

export function Budgets({ data, today, month, onMonth, back, notify }: {
  data: Snapshot; today: string; month: string; onMonth: (value: string) => void; back: () => void; notify: (value: string) => void
}) {
  const repository = useRepository()
  const carryTask = useAction()
  const [editing, setEditing] = useState<Budget | 'total' | 'category' | null>(null)
  const rows = data.budgets.filter(row => row.month === month)
  const prior = !rows.length ? latestPriorBudgets(data.budgets, month) : undefined
  const spending = monthlySpending(data.bills, month)
  const total = rows.find(row => row.categoryId === '')
  const categories = data.categories.filter(row => row.type === 'expense')
  const categoryBudgets = categories.flatMap(category => {
    const budget = rows.find(row => row.categoryId === category.id)
    return budget ? [{ category, budget, usage: budgetUsage(budget, spending) }] : []
  }).sort((a, b) => Number(b.usage.over) - Number(a.usage.over))
  const usage = total && budgetUsage(total, spending)
  const current = month === today.slice(0, 7)
  const amount = usage ? (usage.over ? -usage.remaining : usage.remaining) : spending.get('') ?? 0n
  const display = money(amount)

  return <div className="budgets-page">
    <MonthToolbar month={month} onMonth={onMonth} back={back}>
      {total && <button type="button" className="icon-button" aria-label="编辑月度总预算"
        onClick={() => setEditing(total)}><Icon name="edit" size={21} /></button>}
    </MonthToolbar>
    <section className="budget-total" data-over={usage?.over} aria-label="月度总预算">
      <h2 className="binder-heading">{usage ? usage.over ? '已超出' : '剩余预算' : '当月已支出'}</h2>
      <strong className="budget-amount" data-long={display.length > 11}>
        {display.slice(0, -3)}<small>{display.slice(-3)}</small>
      </strong>
      {usage ? <>
        <BudgetUsage usage={usage} />
        {current && !usage.over && <div className="budget-daily">日均可花 <strong>{money(dailyAllowance(usage.remaining, today))}</strong></div>}
      </> : <div className="budget-empty-actions">
        <button className="primary-button" type="button" onClick={() => setEditing('total')}>设置月度预算</button>
        {prior && <button className="secondary-button" type="button" disabled={carryTask.busy}
          onClick={() => void carryTask.run(async () => {
            const copied = await repository.copyBudgetsFromMonth(prior.month, month)
            notify(`已沿用 ${monthLabel(prior.month)} 的 ${copied} 项预算`)
          })}>
          {carryTask.busy ? '沿用中…' : `沿用 ${Number(prior.month.slice(5))} 月预算（${prior.rows.length} 项）`}
        </button>}
      </div>}
      {carryTask.error && <p className="form-error" role="alert">{carryTask.error}</p>}
    </section>
    <section className="budget-list" aria-label="分类预算">
      <div className="binder-section-heading">
        <h2 className="binder-heading">分类预算</h2>
        {categories.length > categoryBudgets.length && <button className="binder-all" type="button"
          aria-label="新增分类预算" onClick={() => setEditing('category')}><Icon name="plus" size={16} />新增</button>}
      </div>
      {categoryBudgets.length ? categoryBudgets.map(({ category, budget, usage }) =>
        <button type="button" className="budget-category" key={budget.id} data-over={usage.over} onClick={() => setEditing(budget)}>
          <span className="budget-category-title">
            <CategoryBadge category={category} size={32} />{category.name}
            <strong>{usage.over ? '超出' : '剩余'} {money(usage.over ? -usage.remaining : usage.remaining)}</strong>
            <Icon name="caret-right" size={15} />
          </span>
          <BudgetUsage usage={usage} />
        </button>) : <div className="card">
          <Empty icon={<FeatureIcon name="budgets" size={32} />} title="还没有分类预算" />
        </div>}
    </section>
    <DialogPresence>{editing && <BudgetEditor key="budget" data={data} month={month} mode={editing} close={() => setEditing(null)} notify={notify} />}</DialogPresence>
  </div>
}

export function BudgetUsage({ usage }: { usage: ReturnType<typeof budgetUsage> }) {
  const { limit, used, rate, over } = usage
  const fill = Math.min(100, rate)
  return <span className="budget-usage" data-warning={!over && rate >= 80 || undefined}>
    <span className="budget-progress" role="progressbar" aria-label="预算使用率"
      aria-valuemin={0} aria-valuemax={100} aria-valuenow={fill} aria-valuetext={(over ? '超预算，' : '') + '已用 ' + rate + '%'}>
      <span style={{ transform: 'scaleX(' + fill / 100 + ')' }} />
    </span>
    <span className="budget-numbers"><span>已用 {money(used)} / {money(limit)}</span><b>{rate}%</b></span>
  </span>
}

function BudgetEditor({ data, month, mode, close, notify }: {
  data: Snapshot; month: string; mode: Budget | 'total' | 'category'; close: () => void; notify: (value: string) => void
}) {
  const repository = useRepository()
  const budget = typeof mode === 'object' ? mode : undefined
  const [categoryId, setCategoryId] = useState(budget?.categoryId ?? '')
  const [amount, setAmount] = useState(budget ? inputAmount(budget.amountFen) : '')
  const [confirm, setConfirm] = useState(false)
  const task = useAction()
  const options = data.categories.filter(row => row.type === 'expense'
    && !data.budgets.some(budget => budget.month === month && budget.categoryId === row.id))
  return <>
    <Sheet title={budget ? '编辑预算' : mode === 'total' ? '设置月度总预算' : '设置分类预算'} close={close} compact busy={task.busy}>
      <form className="sheet-form" onSubmit={event => {
        event.preventDefault()
        void task.run(async () => {
          const amountFen = parseAmount(amount)
          if (!amountFen) throw new Error('请输入大于 0 的预算金额')
          if (mode === 'category' && !categoryId) throw new Error('请选择分类')
          await repository.saveBudget({ month, categoryId, amountFen })
          close()
          notify('预算已保存')
        })
      }}>
        <div className="sheet-scroll field-grid">
          {mode === 'category' && <label className="field full-field">分类<Select value={categoryId} onChange={event => setCategoryId(event.currentTarget.value)} required>
            <option value="">选择分类</option>{options.map(row => <option key={row.id} value={row.id}>{row.name}</option>)}
          </Select></label>}
          <label className="field full-field">预算金额（元）<input required inputMode="decimal" value={amount}
            onChange={event => setAmount(event.currentTarget.value)} /></label>
          {task.error && <p className="form-error full-field" role="alert">{task.error}</p>}
        </div>
        <footer className="sheet-footer">
          {budget && <button type="button" className="icon-button danger-text" aria-label="删除预算" onClick={() => setConfirm(true)}><Icon name="delete" size={20} /></button>}
          <button type="submit" className="primary-button" disabled={task.busy}>{task.busy ? '保存中…' : '保存预算'}</button>
        </footer>
      </form>
    </Sheet>
    <DialogPresence>{confirm && budget && <Confirm key="budget-delete" title="删除这项预算？" description="所选月份的这项预算及进度将被移除。"
      actionLabel="删除预算" close={() => setConfirm(false)} action={async () => { await repository.deleteBudget(budget.id); close(); notify('预算已删除') }} />}</DialogPresence>
  </>
}
