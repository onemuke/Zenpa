import type { budgetUsage } from '../data/budgets'
import { useDisplayMoney } from '../native/preferences'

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
