import { dayLabel, money, summarize } from '../data/format'
import { billTypeLabels } from '../data/model'
import type { Bill, Snapshot } from '../data/model'
import { CategoryBadge } from './icons'

export function BillDay({ date, bills, data, editBill, today, mask = false }: {
  date: string; bills: Bill[]; data: Snapshot; editBill: (bill: Bill) => void; today?: string; mask?: boolean
}) {
  const day = summarize(bills)
  const categories = new Map(data.categories.map(row => [row.id, row]))
  const accounts = new Map(data.accounts.map(row => [row.id, row]))
  return <section className="card bill-day">
    <header>
      <h3>{dayLabel(date, true)}{date === today && <span className="today-mark">今天</span>}</h3>
      <div>
        {day.income > 0n && <span>收入 {mask ? '••••' : money(day.income)}</span>}
        {day.expense > 0n && <span>支出 {mask ? '••••' : money(day.expense)}</span>}
      </div>
    </header>
    {bills.map(bill => {
      const category = categories.get(bill.categoryId)
      const name = category?.name ?? billTypeLabels[bill.type]
      const account = accounts.get(bill.accountId)?.name
      const description = [bill.note && name, account].filter(Boolean).join(' · ')
      const amount = mask ? '••••' : (bill.type === 'income' ? '+' : '−') + money(bill.amountFen)
      return <button className="record-row" type="button" key={bill.id} data-bill-id={bill.id} onClick={() => editBill(bill)}
        aria-label={['编辑', bill.note || name, description, mask ? '金额已隐藏' : amount, bill.imageData && '有图片备注'].filter(Boolean).join(' ')}>
        <CategoryBadge category={category} type={bill.type} />
        <span className="row-copy"><strong>{bill.note || name}</strong>{description && <small>{description}</small>}</span>
        {bill.imageData && <img className="bill-thumbnail" src={bill.imageData} alt="" loading="lazy" />}
        <strong className={'row-money ' + bill.type}>{amount}</strong>
      </button>
    })}
  </section>
}
