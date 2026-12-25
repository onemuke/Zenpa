import { useDeferredValue, useEffect, useMemo, useState } from 'react'
import { inputAmount, nextRenewal, parseAmount, toCnyFen } from '../data/format'
import { periodLabel, periods, type Bill, type BookData, type Period, type Renewal, type Subscription } from '../data/model'
import { remainingPeriods, suggestedDue } from '../data/subscriptions'
import { useDisplayMoney } from '../native/preferences'
import { DateField } from '../ui/DatePicker'
import { useRepository } from '../ui/RepositoryProvider'
import { useBillsByIds } from '../ui/use-bills'
import { Confirm, Empty, Sheet, useAction } from '../ui/controls'
import { Select } from '../ui/OptionPicker'
import { Icon, IconBadge } from '../ui/icons'
import { DialogPresence } from '../ui/animation'

const pickPageSize = 60

export function PeriodPicker({ value, change }: { value: Period; change: (period: Period) => void }) {
  const days = typeof value === 'string'
  const [custom, setCustom] = useState(days && !['30d', '31d'].includes(value))
  return <div className="cycle-picker">
    <div className="subscription-periods" role="group" aria-label="扣费方式">
      <button type="button" aria-pressed={days} onClick={() => { if (!days) { setCustom(false); change('30d') } }}>固定天数</button>
      <button type="button" aria-pressed={!days} onClick={() => { if (days) change(1) }}>固定扣款日</button>
    </div>
    <div className="subscription-periods" role="group" aria-label="扣费周期">
      {days ? <>
        {(['30d','31d'] as const).map(p => <button type="button" key={p} aria-pressed={!custom && value === p}
          onClick={() => { setCustom(false); change(p) }}>{periodLabel(p)}</button>)}
        {custom ? <label className="custom-days"><input aria-label="有效天数" inputMode="numeric" required autoFocus
          pattern="[1-9][0-9]{0,3}" maxLength={4} value={value.slice(0,-1)} onFocus={e => e.target.select()}
          onChange={e => change((e.target.value.replace(/\D/g, '').replace(/^0+/, '') + 'd') as Period)} />天</label>
          : <button type="button" onClick={() => setCustom(true)}>自定义</button>}
      </> : periods.map(p => <button type="button" key={p} aria-pressed={value === p} onClick={() => change(p)}>{periodLabel(p)}</button>)}
    </div>
  </div>
}

type Props = { data: BookData; today: string; close: () => void }
export function PaymentHistory({ data, item, today, close, editBill, initial }: Props & {
  item: Subscription; editBill?: (bill: Bill) => void; initial?: Renewal
}) {
  const { compactMoney } = useDisplayMoney()
  const [mode, setMode] = useState<'list' | 'add' | 'edit' | 'pick' | 'new' | 'review'>(initial ? 'edit' : 'list')
  const [rowId, setRowId] = useState(initial?.id)
  const [due, setDue] = useState(initial?.dueDate ?? item.nextRenewalDate)
  const [paid, setPaid] = useState(today)
  const [amount, setAmount] = useState(inputAmount(toCnyFen(item.amountMinor, item.currency)))
  const [query, setQuery] = useState('')
  const deferredQuery = useDeferredValue(query)
  const [month, setMonth] = useState('')
  const [limit, setLimit] = useState(pickPageSize)
  const [choices, setChoices] = useState<Map<string, string>>(new Map())
  const [pickedMap, setPickedMap] = useState<Map<string, Bill>>(new Map())
  const [candidates, setCandidates] = useState<Bill[]>([])
  const [hasMore, setHasMore] = useState(false)
  const [remove, setRemove] = useState(false)
  const task = useAction()
  const repository = useRepository()
  const history = useMemo(
    () => data.renewals.filter(r => r.subscriptionId === item.id).sort((a, b) => a.dueDate < b.dueDate ? 1 : a.dueDate > b.dueDate ? -1 : 0),
    [data.renewals, item.id],
  )
  const historyIds = useMemo(() => history.map(r => r.id), [history])
  const bills = useBillsByIds(historyIds)
  const row = history.find(r => r.id === rowId)
  const bill = rowId ? bills.get(rowId) : undefined
  useEffect(() => {
    if (rowId && !row) { setRowId(undefined); setMode('list'); setChoices(new Map()); setPickedMap(new Map()) }
    if (row) setDue(row.dueDate)
  }, [rowId, row?.dueDate])

  const excluded = useMemo(() => new Set(data.gear.flatMap(g => g.purchaseBillIds ?? [])), [data.gear])
  const categoryNames = useMemo(() => new Map(data.categories.map(c => [c.id, c.name])), [data.categories])
  const monthOptions = useMemo(() => {
    const months = new Set<string>()
    for (const day of data.dayStats) {
      if (day.expenseFen > 0) months.add(day.date.slice(0, 7))
    }
    return [...months].sort().reverse()
  }, [data.dayStats])

  useEffect(() => {
    if (mode !== 'pick') return
    let cancelled = false
    const needle = deferredQuery.trim().toLowerCase()
    const start = month ? month + '-01' : ''
    const end = month ? month + '-31' : '\uffff'
    const matchesBill = (b: Bill) =>
      b.type === 'expense' && !b.subscriptionId && !excluded.has(b.id)
      && (!needle || b.note.toLowerCase().includes(needle))

    void (async () => {
      const sameCategory: Bill[] = []
      const otherCategory: Bill[] = []
      let more = false
      const target = limit + 1

      // First scan same-category expenses in reverse date order (matching original sort priority).
      await repository.scanBillsReverse({ start, end, categoryId: item.categoryId, chunkSize: 300 }, rows => {
        if (cancelled) return false
        for (const b of rows) {
          if (!matchesBill(b)) continue
          if (sameCategory.length < target) sameCategory.push(b)
          else { more = true; return false }
        }
        return sameCategory.length < target
      })
      if (cancelled) return

      if (sameCategory.length < target) {
        const remaining = target - sameCategory.length
        await repository.scanBillsReverse({ start, end, chunkSize: 500 }, rows => {
          if (cancelled) return false
          for (const b of rows) {
            if (b.categoryId === item.categoryId || !matchesBill(b)) continue
            if (otherCategory.length < remaining) otherCategory.push(b)
            else { more = true; return false }
          }
          return otherCategory.length < remaining
        })
      }
      if (cancelled) return

      const combined = [...sameCategory, ...otherCategory]
      if (combined.length > limit) {
        more = true
        combined.length = limit
      }
      setCandidates(combined)
      setHasMore(more)
    })()

    return () => { cancelled = true }
  }, [mode, repository, item.categoryId, month, deferredQuery, limit, excluded, data.dayStats])

  function list() {
    task.clearError()
    setMode('list')
    setRowId(undefined)
    setChoices(new Map())
    setPickedMap(new Map())
    setQuery('')
    setMonth('')
    setLimit(pickPageSize)
  }
  function back() {
    if (mode === 'review') { setMode('pick'); task.clearError() }
    else if (mode === 'list') close()
    else list()
  }
  const selected = useMemo(
    () => [...choices.entries()].flatMap(([id, dueDate]) => {
      const b = pickedMap.get(id)
      return b ? [{ bill: b, dueDate }] : []
    }),
    [choices, pickedMap],
  )
  function save() {
    void task.run(async () => {
      if (mode === 'review' && selected.length !== choices.size) throw new Error('账单已变更，请重新选择')
      const entries = mode === 'review' ? selected
        : mode === 'new' ? [{ dueDate: due, paidDate: paid, amountFen: parseAmount(amount) ?? 0 }]
        : [{ dueDate: due, bill }]
      await repository.managePayments(item, entries, row)
      list()
    })
  }
  const titles = { list: '缴费记录', add: '添加缴费记录', edit: '管理缴费记录', pick: '选择已有账单', new: '新增缴费并记账', review: '核对所属期次' }
  function add() {
    setRowId(undefined)
    setMode('add')
    setDue(item.nextRenewalDate)
    setPaid(today)
    setAmount(inputAmount(toCnyFen(item.amountMinor, item.currency)))
  }
  return <>
    <Sheet title={titles[mode]} close={back} busy={task.busy}>
      <div className="sheet-scroll payment-list" key={mode}>
        <div className="payment-banner"><IconBadge appearance={item} size={32}/><strong>{item.name}</strong>
          <b>{mode === 'list' ? compactMoney(history.reduce((sum,r) => sum + r.amountFen,0)) : compactMoney(item.amountMinor,item.currency)}</b></div>
        {mode === 'list' && <>
          <strong>累计已付 · {history.length} 期</strong>
          {history.map(r => <button className="payment-ticket" key={r.id} onClick={() => { setRowId(r.id); setDue(r.dueDate); setMode('edit') }}>
            <span>{r.dueDate} 期<small>{r.paidDate} 实付{!bills.has(r.id) && ' · 账单已删'}</small></span>
            <b>{compactMoney(r.amountFen)}</b><Icon name="caret-right" size={16}/></button>)}
          {!history.length && <Empty art="payment" size={88} title="还没有缴费记录"
            action={{ label: '点小电视添加缴费记录', run: add }} />}
        </>}
        {mode === 'add' && <>
          <button className="primary-button" onClick={() => { setLimit(pickPageSize); setMode('pick') }}>选择已有账单</button>
          <button className="secondary-button" onClick={() => { setDue(suggestedDue(item,today)); setMode('new') }}>新增缴费并记账</button>
        </>}
        {mode === 'edit' && row && <>
          <strong>{row.paidDate} 实付 · {compactMoney(row.amountFen)}</strong>
          <label className="field">所属期次<DateField title="所属期次" value={due} future onChange={setDue}/></label>
          {bill && editBill && <button className="secondary-button" onClick={() => editBill(bill)}>查看账单</button>}
          <button className="secondary-button" onClick={() => { setLimit(pickPageSize); setMode('pick') }}>{bill ? '更换关联账单' : '重新关联账单'}</button>
          <button className="secondary-button danger-text" onClick={() => setRemove(true)}>{bill ? '解除关联' : '移除缴费记录'}</button>
        </>}
        {mode === 'new' && <>
          <label className="field">人民币实付金额<input inputMode="decimal" value={amount} onChange={e => setAmount(e.target.value)}/></label>
          <label className="field">实付日期<DateField title="实付日期" value={paid} max={today} onChange={d => {setPaid(d);setDue(suggestedDue(item,d))}}/></label>
          <label className="field">所属期次<DateField title="所属期次" value={due} future onChange={setDue}/></label>
        </>}
        {mode === 'pick' && <>
          <label className="search-field"><Icon name="search"/><input type="search" placeholder="搜索账单备注" value={query} onChange={e => { setQuery(e.target.value); setLimit(pickPageSize) }}/></label>
          <Select value={month} aria-label="账单月份" onChange={e => { setMonth(e.target.value); setLimit(pickPageSize) }}>
            <option value="">全部月份</option>{monthOptions.map(m => <option key={m}>{m}</option>)}
          </Select>
          {candidates.map(b => <button key={b.id} className="payment-ticket" aria-pressed={choices.has(b.id)} onClick={() => {
            const next = new Map(row ? [] : choices)
            const nextPicked = new Map(row ? [] : pickedMap)
            if (choices.has(b.id)) { next.delete(b.id); nextPicked.delete(b.id) }
            else { next.set(b.id, row ? due : suggestedDue(item,b.date)); nextPicked.set(b.id, b) }
            setChoices(next)
            setPickedMap(nextPicked)
          }}><span>{b.note || categoryNames.get(b.categoryId)}<small>{b.date}</small></span>
            <b>{compactMoney(b.amountFen)}</b><Icon name={choices.has(b.id) ? 'check-circle' : 'plus'} size={18}/></button>)}
          {hasMore && <button type="button" className="secondary-button" onClick={() => setLimit(v => v + pickPageSize)}>显示更多</button>}
          {!candidates.length && <Empty art={query || month ? 'search' : 'payment'} size={82} title="没有可关联的支出" />}
        </>}
        {((mode === 'new' || mode === 'edit') && due === item.nextRenewalDate || mode === 'review' && selected.some(e => e.dueDate === item.nextRenewalDate)) &&
          <Following item={item} count={history.length + 1}/>}
        {mode === 'review' && row && <strong>更换后保留原账单</strong>}
        {mode === 'review' && selected.map(({bill:b, dueDate:d}) => <label className="field" key={b.id}>
          {b.date} 实付 {compactMoney(b.amountFen)} · {d === item.nextRenewalDate ? '当前期' : '所属期次'}
          <DateField title="所属期次" value={d} future onChange={date => setChoices(new Map(choices).set(b.id,date))}/>
        </label>)}
      </div>
      {task.error && <p className="form-error">{task.error}</p>}
      {mode !== 'add' && <footer className="sheet-footer">
        {mode !== 'list' && <button className="secondary-button" onClick={back} disabled={task.busy}>返回</button>}
        <button className="primary-button" disabled={task.busy || (mode === 'pick' && !choices.size) || (mode === 'edit' && due === row?.dueDate)}
          onClick={mode === 'list' ? add : mode === 'pick' ? () => setMode('review') : save}>
          {mode === 'list' ? '添加记录' : mode === 'pick' ? '核对期次 · ' + choices.size : mode === 'review' ? '确认关联' : mode === 'edit' ? '保存期次' : '确认记账'}</button>
      </footer>}
    </Sheet>
    <DialogPresence>{remove && row && <RemovePayment data={data} item={item} row={row} hasBill={!!bill} close={() => setRemove(false)} done={list}/>}</DialogPresence>
  </>
}

function Following({ item, count }: { item: Subscription; count: number }) {
  if (item.status !== 'active') return <strong>请先恢复契约或选择历史期次</strong>
  const nextRenewalDate = nextRenewal(item.nextRenewalDate, item.period, item.renewalDay)
  return <strong>{remainingPeriods({ ...item, nextRenewalDate }, count)
    ? '确认后下次扣款 ' + nextRenewalDate : '本期缴费后结束'}</strong>
}

function canRestore(data: BookData, row: Renewal) {
  return !data.renewals.some(r => r.subscriptionId === row.subscriptionId && r.dueDate > row.dueDate)
}

function RemovePayment({ data, item, row, hasBill, close, done }: Omit<Props,'today'> & { item: Subscription; row: Renewal; hasBill: boolean; done: () => void }) {
  const repository = useRepository()
  const [restore,setRestore] = useState(false)
  const [del,setDel] = useState(false)
  return <Confirm title={'移除「' + item.name + '」缴费记录？'} close={close}
    description={<>{row.dueDate} 期{hasBill && !del && ' · 保留原账单'}
      {canRestore(data,row) && <label className="payment-check"><input type="checkbox" checked={restore} onChange={e => setRestore(e.target.checked)}/>恢复本期待缴</label>}
      {hasBill && <label className="payment-check danger-text"><input type="checkbox" checked={del} onChange={e => setDel(e.target.checked)}/>同时删除原账单</label>}</>}
    actionLabel={del ? '移除并删除账单' : hasBill ? '解除关联' : '移除记录'}
    action={async () => { await repository.managePayments(item,[],row,restore,del); done() }}/>
}

export function BillContract({ bill, data, close, done }: Omit<Props,'today'> & { bill: Bill; done: () => void }) {
  const { compactMoney } = useDisplayMoney()
  const repository = useRepository()
  const previous = data.renewals.find(r => r.id === bill.id)
  const origin = data.subscriptions.find(s => s.id === previous?.subscriptionId)
  const [item,setItem] = useState(origin)
  const [due,setDue] = useState(previous?.dueDate ?? '')

  const [remove,setRemove] = useState(false)
  const [restore,setRestore] = useState(false)
  const task = useAction()
  return <>
    <Sheet title="关联契约" close={close} busy={task.busy}>
      <div className="sheet-scroll payment-list">
        <strong>{bill.date} · {compactMoney(bill.amountFen)} {bill.note}</strong>
        <label className="field">契约<Select value={item?.id ?? ''} onChange={e => {
          const next = data.subscriptions.find(s => s.id === e.target.value)
          setItem(next)
          setDue(next ? next.id === origin?.id ? previous!.dueDate : suggestedDue(next,bill.date) : '')
        }}><option value="">选择契约</option>{data.subscriptions.map(s => <option key={s.id} value={s.id}>{s.name} · {s.nextRenewalDate}</option>)}</Select></label>
        {item && <label className="field">所属期次<DateField title="所属期次" value={due} future onChange={setDue}/></label>}
        {item && due === item.nextRenewalDate && <Following item={item} count={data.renewals.filter(r => r.subscriptionId === item.id).length + 1}/>}
        {previous && origin && item && item.id !== origin.id && canRestore(data,previous) &&
          <label className="payment-check"><input type="checkbox" checked={restore} onChange={e => setRestore(e.target.checked)}/>恢复「{origin.name}」本期待缴</label>}
        {origin && <button className="secondary-button danger-text" onClick={() => setRemove(true)}>解除与「{origin.name}」的关联</button>}
        {task.error && <p className="form-error">{task.error}</p>}
      </div>
      <footer className="sheet-footer"><button className="primary-button" disabled={!item || task.busy || (item.id === origin?.id && due === previous?.dueDate)}
        onClick={() => item && void task.run(async () => { await repository.managePayments(item,[{bill,dueDate:due}],previous,restore); done() })}>确认关联</button></footer>
    </Sheet>
    <DialogPresence>{remove && previous && origin && <RemovePayment item={origin} data={data} row={previous} hasBill close={() => setRemove(false)} done={done}/>}</DialogPresence>
  </>
}
