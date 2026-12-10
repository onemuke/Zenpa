import { DialogPresence } from '../ui/animation'
import { CategoryBadge, FeatureIcon, Icon } from '../ui/icons'
import { useState } from 'react'
import { budgetUsage, monthlySpending } from '../data/budgets'
import { inputAmount, money, parseAmount } from '../data/format'
import type { Budget, Snapshot } from '../data/model'
import { useRepository } from '../ui/RepositoryProvider'
import { Confirm, Empty, Select, Sheet, useAction } from '../ui/controls'
import { LedgerMonthHeader } from '../ui/p4'

export function Budgets({ data, month, onMonth, back, notify }: {
  data: Snapshot; month: string; onMonth: (value: string) => void; back: () => void; notify: (value: string) => void
}) {
  const [editing, setEditing] = useState<Budget | 'total' | 'category' | null>(null)
  const rows = data.budgets.filter(row => row.month === month)
  const spending = monthlySpending(data.bills, month)
  const total = rows.find(row => row.categoryId === '')
  const categories = data.categories.filter(row => row.type === 'expense')
  const categoryBudgets = categories.flatMap(category => {
    const budget = rows.find(row => row.categoryId === category.id)
    return budget ? [{ category, budget }] : []
  })

  return <div className="budgets-page">
    <LedgerMonthHeader title="预算" month={month} onMonth={onMonth} back={back} />
    <section className="card budget-panel budget-total">
      <div className="section-heading">
        <h2 className="budget-heading">月度总预算</h2>
        <button className="secondary-button budget-edit" type="button" aria-label={total ? '编辑月度总预算' : undefined}
          onClick={() => setEditing(total ?? 'total')}>{total ? '编辑' : '设置预算'}</button>
      </div>
      {total ? <Usage row={total} spending={spending} /> : <div className="budget-unset">
        <FeatureIcon name="budgets" size={37} />
        <div><small>本月已支出</small><strong>{money(spending.get('') ?? 0n)}</strong></div>
      </div>}
    </section>
    <section className="budget-categories" aria-label="分类预算">
      <div className="section-heading">
        <h2 className="budget-heading">分类预算</h2>
        {categories.length > categoryBudgets.length && <button className="primary-button budget-edit" type="button"
          aria-label="新增分类预算" onClick={() => setEditing('category')}>
          <Icon name="plus" size={16} />新增
        </button>}
      </div>
      <div className="budget-list">
        {categoryBudgets.length ? categoryBudgets.map(({ category, budget }) =>
          <section className="card budget-panel budget-category" key={budget.id}>
            <div className="section-heading">
              <h3><CategoryBadge category={category} className="budget-category-icon" size={28} />{category.name}</h3>
              <button className="secondary-button budget-edit" type="button" onClick={() => setEditing(budget)}
                aria-label={'编辑' + category.name + '预算'}>编辑</button>
            </div>
            <Usage row={budget} spending={spending} />
          </section>) : <div className="card budget-panel">
          <Empty icon={<FeatureIcon name="budgets" size={32} />} title="还没有分类预算" />
        </div>}
      </div>
    </section>
    <DialogPresence>{editing && <BudgetEditor key="budget" data={data} month={month} mode={editing} close={() => setEditing(null)} notify={notify} />}</DialogPresence>
  </div>
}

function Usage({ row, spending }: { row: Budget; spending: Map<string, bigint> }) {
  const { limit, used, remaining, rate, over } = budgetUsage(row, spending)
  const fill = Math.min(100, rate)
  return <div className="budget-usage" data-over={over}>
    <div className="budget-status">
      {over && <span className="budget-over-label">超预算</span>}
      <span>已用 <strong>{rate}%</strong></span>
    </div>
    <div className="budget-progress" role="progressbar" aria-label="预算使用率"
      aria-valuemin={0} aria-valuemax={100} aria-valuenow={fill} aria-valuetext={(over ? '超预算，' : '') + '已用 ' + rate + '%'}>
      <span style={{ transform: 'scaleX(' + fill / 100 + ')' }} />
    </div>
    <dl className="budget-numbers">
      <div><dt>预算</dt><dd>{money(limit)}</dd></div>
      <div><dt>已用</dt><dd>{money(used)}</dd></div>
      <div><dt>{over ? '已超出' : '剩余'}</dt><dd>{money(over ? -remaining : remaining)}</dd></div>
    </dl>
  </div>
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
