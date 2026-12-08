import { useState } from 'react'
import { inputAmount, money, parseAmount } from '../data/format'
import { orderQuickCategories } from '../data/quick-entry'
import type { BillType, Category, Snapshot } from '../data/model'
import { Sheet, TypeSwitch, useAction } from './controls'
import { CategoryBadge, Icon } from './icons'
import { useRepository } from './RepositoryProvider'

export function CategoryPicker({ categories, selected, choose, close }: {
  categories: Category[]; selected: string; choose: (id: string) => void; close: () => void
}) {
  return <Sheet title="全部分类" close={close} compact>
    <div className="sheet-scroll category-grid-picker" role="group" aria-label="全部分类">
      {categories.map(row => <button type="button" key={row.id} className="quick-item" aria-pressed={row.id === selected}
        onClick={() => { choose(row.id); close() }}>
        <CategoryBadge category={row} className="quick-glyph" size={18} /><strong>{row.name}</strong>
      </button>)}
    </div>
  </Sheet>
}

export function QuickCategorySettings({ data, initialType, close }: { data: Snapshot; initialType: BillType; close: () => void }) {
  const repository = useRepository()
  const [type, setType] = useState(initialType)
  const task = useAction()
  const rows = orderQuickCategories(data.categories.filter(row => row.type === type), data.settings.suggestionsEnabled ? data.bills : [])
  const sameGroup = (a: Category, b?: Category) => b && !a.quickHidden && !b.quickHidden && !!a.quickPinned === !!b.quickPinned
  return <Sheet title="常用分类设置" close={close} busy={task.busy}>
    <div className="sheet-scroll">
      <TypeSwitch value={type} onChange={value => { if (value !== 'all') setType(value) }} />
      {rows.map((row, index) => <div className="category-row quick-manager-row" key={row.id}>
        <span className="quick-category-label"><CategoryBadge category={row} className="quick-glyph" size={18} /><span>{row.name}</span></span>
        <button type="button" className="icon-button" aria-label={(row.quickHidden ? '显示' : '隐藏') + row.name}
          aria-pressed={!!row.quickHidden} disabled={task.busy}
          onClick={() => void task.run(() => repository.setQuickCategory(row.id, { hidden: !row.quickHidden }))}>
          {row.quickHidden ? <Icon name="hide" size={17} /> : <Icon name="show" size={17} />}
        </button>
        <button type="button" className="icon-button" aria-label={(row.quickPinned ? '取消置顶' : '置顶') + row.name}
          aria-pressed={!!row.quickPinned} disabled={task.busy || row.quickHidden}
          onClick={() => void task.run(() => repository.setQuickCategory(row.id, { pinned: !row.quickPinned }))}>
          {row.quickPinned ? <Icon name="pin-off" size={17} /> : <Icon name="pin" size={17} />}
        </button>
        <button type="button" className="icon-button" aria-label={'上移' + row.name}
          disabled={task.busy || !sameGroup(row, rows[index - 1])}
          onClick={() => void task.run(() => repository.moveQuickCategory(row.id, -1))}><Icon name="arrow-up" size={17} /></button>
        <button type="button" className="icon-button" aria-label={'下移' + row.name}
          disabled={task.busy || !sameGroup(row, rows[index + 1])}
          onClick={() => void task.run(() => repository.moveQuickCategory(row.id, 1))}><Icon name="arrow-down" size={17} /></button>
      </div>)}
      {task.error && <p className="form-error" role="alert">{task.error}</p>}
    </div>
  </Sheet>
}

export function QuickAmountSettings({ amounts, close }: { amounts: number[]; close: () => void }) {
  const [draft, setDraft] = useState('')
  const repository = useRepository()
  const task = useAction()
  return <Sheet title="快捷金额" close={close} compact busy={task.busy}>
    <form className="sheet-form" onSubmit={event => {
      event.preventDefault()
      void task.run(async () => {
        const amount = parseAmount(draft)
        if (!amount) throw new Error('请输入大于 0 的金额')
        await repository.setQuickAmount(amount, true)
        setDraft('')
      })
    }}>
      <div className="sheet-scroll quick-amount-settings">
        <div className="tag-options">
          {amounts.map(amount => <button className="tag-option" key={amount} type="button" disabled={task.busy}
            aria-label={'移除快捷金额 ' + inputAmount(amount)} onClick={() => void task.run(() => repository.setQuickAmount(amount, false))}>
            {money(amount)} <Icon name="close" size={14} />
          </button>)}
        </div>
        <div className="quick-amount-form">
          <label className="field">常用金额（元）<input inputMode="decimal" required value={draft}
            onChange={event => setDraft(event.currentTarget.value)} /></label>
          <button className="secondary-button" type="submit" disabled={task.busy}><Icon name="plus" size={16} />添加</button>
        </div>
        {task.error && <p className="form-error" role="alert">{task.error}</p>}
      </div>
    </form>
    <footer className="sheet-footer">
      <button className="primary-button" type="button" disabled={task.busy} onClick={close}><Icon name="check" size={17} />完成</button>
    </footer>
  </Sheet>
}
