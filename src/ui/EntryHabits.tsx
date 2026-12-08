import { daysInMonth, localDate } from '../data/format'
import type { Snapshot } from '../data/model'
import { CategoryBadge, Icon } from './icons'

export function EntryHabits({ data, month, today }: { data: Snapshot; month: string; today: string }) {
  const countByDay = Array<number>(daysInMonth(month)).fill(0)
  const nameById = new Map(data.categories.map(category => [category.id, category]))
  const bills = data.bills.flatMap(bill => {
    if (bill.source !== 'manual') return []
    const recorded = localDate(new Date(bill.createdAt))
    if (recorded > today || !recorded.startsWith(month)) return []
    countByDay[Number(recorded.slice(-2)) - 1]++
    return [{ bill, recorded }]
  })
  const count = bills.length
  const activeDays = countByDay.filter(Boolean).length
  const totalDays = month === today.slice(0, 7) ? Number(today.slice(-2)) : countByDay.length
  const templateCount = bills.filter(({ bill }) => !!bill.templateId).length
  const backfilled = bills.filter(({ bill, recorded }) => bill.date < recorded).length
  const recent = [...new Set(bills.sort((a, b) => b.bill.createdAt.localeCompare(a.bill.createdAt)).map(({ bill }) => bill.categoryId))]
    .slice(0, 3).flatMap(id => { const category = nameById.get(id); return category ? [category] : [] })
  const percentage = (part: number) => count ? Math.round(100 * part / count) + '%' : '—'

  return <details className="card budget-card habit-card">
    <summary><Icon name="calendar" size={18} /><strong>记账习惯</strong><span>按手动记账日</span></summary>
    {count ? <>
      <div className="habit-summary">
        <div><span>记账天数</span><strong>{activeDays} / {totalDays} 天</strong></div>
        <div><span>模板使用率</span><strong>{percentage(templateCount)}</strong></div>
        <div><span>补记比例</span><strong>{percentage(backfilled)}</strong></div>
      </div>
      <div className="habit-grid" aria-label="每日手动记账数量">
        {countByDay.slice(0, totalDays).map((value, index) => <div key={index} data-active={value > 0} aria-label={(index + 1) + ' 日 ' + value + ' 笔'}>
          <span>{index + 1}日</span><strong>{value || '—'}</strong>
        </div>)}
      </div>
      {!!recent.length && <div className="habit-categories"><span>最近分类</span>
        {recent.map(category => <span className="tag-option" key={category.id}><CategoryBadge category={category} size={14} />{category.name}</span>)}
      </div>}
    </> : <p className="quiet-row" role="status">所选月份还没有手动记账</p>}
  </details>
}
