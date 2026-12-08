import { forwardRef } from 'react'
import { AnimatePresence, m, useIsPresent } from 'motion/react'
import { dayLabel, money, summarize } from '../data/format'
import { billTypeLabels } from '../data/model'
import type { Bill, Category, Snapshot } from '../data/model'
import { motionEase, motionTime, rowMotion } from './animation'
import { CategoryBadge, Icon } from './icons'

export function BillDay({ date, bills, data, editBill, animateRows = false, today, selection, mask = false }: {
  date: string; bills: Bill[]; data: Snapshot; editBill: (bill: Bill) => void; animateRows?: boolean; today?: string; mask?: boolean
  selection?: { ids: Set<string>; toggle: (id: string) => void }
}) {
  const day = summarize(bills)
  const categories = new Map(data.categories.map(row => [row.id, row]))
  const accounts = new Map(data.accounts.map(row => [row.id, row]))
  const tags = new Map(data.tags.map(row => [row.id, row.name]))
  return <section className="card bill-day">
    <header>
      <h3>{date === today && <span className="today-mark">今天</span>}{dayLabel(date)}</h3>
      <div>{day.income > 0n && <span>收入 {mask ? '••••' : money(day.income)}</span>}{day.expense > 0n && <span>支出 {mask ? '••••' : money(day.expense)}</span>}</div>
    </header>
    <AnimatePresence initial={false} mode="popLayout" propagate>
      {bills.map((bill, index) => <BillRow key={bill.id} bill={bill} category={categories.get(bill.categoryId)}
        description={[bill.note, accounts.get(bill.accountId)?.name, ...(bill.tagIds ?? []).map(id => tags.get(id))].filter(Boolean).join(' · ')}
        editBill={editBill} mask={mask} selected={selection?.ids.has(bill.id)} toggle={selection?.toggle} animated={animateRows && index < 12} />)}
    </AnimatePresence>
  </section>
}

const BillRow = forwardRef<HTMLButtonElement, {
  bill: Bill; category?: Category; description: string; editBill: (bill: Bill) => void; animated: boolean; mask: boolean; selected?: boolean; toggle?: (id: string) => void
}>(function BillRow({ bill, category, description, editBill, animated, mask, selected, toggle }, ref) {
  const present = useIsPresent()
  const label = category?.name ?? billTypeLabels[bill.type]
  return <m.button className="record-row" type="button" ref={ref} data-bill-id={bill.id}
    layout={animated ? 'position' : false} {...(animated && rowMotion)}
    transition={{ duration: animated ? motionTime.row : 0, ease: motionEase }}
    aria-hidden={!present || undefined} disabled={!present} onClick={() => { if (present) toggle ? toggle(bill.id) : editBill(bill) }}
    aria-pressed={toggle ? selected : undefined}
    aria-label={(toggle ? '选择' : '编辑') + [label, mask ? '金额已隐藏' : money(bill.amountFen), bill.note].filter(Boolean).join(' ')}>
    {toggle && <span className="bill-check" data-selected={!!selected}>{selected && <Icon name="check" size={14} />}</span>}
    <CategoryBadge category={category} type={bill.type} />
    <span className="row-copy"><strong>{label}</strong><small>{description}</small></span>
    <strong className={'row-money ' + bill.type}>{mask ? '••••' : (bill.type === 'income' ? '+' : '−') + money(bill.amountFen)}</strong>
    {!toggle && <Icon name="caret-right" size={16} className="row-chevron" />}
  </m.button>
})
