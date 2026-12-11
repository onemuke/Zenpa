import { useMemo, useState } from 'react'
import { money, shortDate } from '../data/format'
import { searchBills, searchKey } from '../data/global-search'
import type { Bill, Snapshot } from '../data/model'
import { Empty, Sheet } from './controls'
import { CategoryBadge, Icon } from './icons'

const pageSize = 40

export function GlobalSearch({ data, close, openBill }: {
  data: Snapshot; close: () => void; openBill: (bill: Bill) => void
}) {
  const [query, setQuery] = useState('')
  const [limit, setLimit] = useState(pageSize)
  const index = useMemo(() => {
    const categories = new Map(data.categories.map(row => [row.id, row]))
    const accounts = new Map(data.accounts.map(row => [row.id, row.name]))
    return [...data.bills].sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt))
      .map(bill => {
        const category = categories.get(bill.categoryId)
        return { row: { bill, category, account: accounts.get(bill.accountId) }, fields: [bill.note, category?.name ?? ''].map(searchKey) }
      })
  }, [data.bills, data.categories, data.accounts])
  const matches = useMemo(() => searchBills(index, query), [index, query])

  function update(value: string) {
    setQuery(value)
    setLimit(pageSize)
  }

  return <Sheet title="搜索账单" close={close}>
    <div className="sheet-scroll ledger-search">
      <form className="search-field" role="search" onSubmit={event => event.preventDefault()}>
        <Icon name="search" size={19} />
        <input type="search" value={query} autoFocus maxLength={80} aria-label="搜索账单" enterKeyHint="search"
          onKeyDown={event => {
            if (event.key !== 'Enter' || event.nativeEvent.isComposing) return
            event.preventDefault()
            event.currentTarget.blur()
          }}
          placeholder="搜索备注、分类或金额" onChange={event => update(event.currentTarget.value)} />
        {query && <button type="button" className="icon-button" aria-label="清除搜索条件" onClick={() => update('')}><Icon name="close" size={17} /></button>}
      </form>
      {!!query.trim() && (!matches.length ? <Empty icon={<Icon name="search" />} title="没有匹配的账单" /> :
        <section aria-label="搜索结果">
          {matches.slice(0, limit).map(({ bill, category, account }) =>
            <button type="button" key={bill.id} className="record-row search-result" onClick={() => openBill(bill)}>
              <CategoryBadge category={category} type={bill.type} />
              <span className="row-copy"><strong>{bill.note || category?.name || '账单'}</strong>
                <small>{[shortDate(bill.date), bill.note && category?.name, account].filter(Boolean).join(' · ')}</small>
              </span>
              <strong className={'row-money ' + bill.type}>{data.settings.home.maskAmounts ? '••••' : (bill.type === 'income' ? '+' : '−') + money(bill.amountFen)}</strong>
            </button>)}
          {matches.length > limit && <button type="button" className="secondary-button search-more" onClick={() => setLimit(value => value + pageSize)}>显示更多</button>}
        </section>)}
    </div>
  </Sheet>
}
