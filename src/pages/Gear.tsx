import { ArrowsDownUpIcon } from '@phosphor-icons/react/dist/csr/ArrowsDownUp'
import gearIcon from '../assets/nav/gear.svg'
import { useBackHandler } from '../native/back-stack'
import { useDisplayMoney } from '../native/preferences'
import { StoredImage } from '../ui/StoredImage'
import { coverStyle } from '../ui/CoverEditor'
import { lazy, startTransition, useMemo, useRef, useState, type CSSProperties } from 'react'
import { gearGroups, gearMetrics, gearStatusLabels, gearTotals, vehicleCategory, vehicleCosts, vehicleExpenses, type VehicleCosts } from '../data/gear'
import { searchKey } from '../data/global-search'
import { resolveIcon } from '../data/icon-catalog'
import type { Bill, BookData, GearCategory, GearItem } from '../data/model'
import { DialogPresence } from '../ui/animation'
import { Confirm, Empty, Sheet, useAction } from '../ui/controls'
import { EmptyArt, type EmptyArtName } from '../ui/EmptyArt'
import { Icon, IconBadge, RecordIcon } from '../ui/icons'
import { P4HeroTitle } from '../ui/p4'
import { SwitchTabs } from '../ui/SwitchTabs'
import { useRepository } from '../ui/RepositoryProvider'
import { useBillsByCategory, useBillsByIds } from '../ui/use-bills'
import { GearCategories } from './GearCategories'

const loadGearEditor = () => import('./GearEditor')
const GearEditor = lazy(() => loadGearEditor().then(module => ({ default: module.GearEditor })))
const GearBillPicker = lazy(() => loadGearEditor().then(module => ({ default: module.GearBillPicker })))

const specialEmptyStates: Record<string, { art: EmptyArtName; title: string; hint: string }> = {
  computer: { art: 'gearComputer', title: '还没有组装电脑', hint: '将硬件组装成一台电脑，随时查看整机配置和成本' },
  hardware: { art: 'gearHardware', title: '还没有电脑硬件', hint: '硬件可以独立收藏，也可以加入组装电脑' },
  game: { art: 'gearGame', title: '还没有游戏收藏', hint: '收藏实体游戏，记录所属平台和购入价格' },
  vehicle: { art: 'gearVehicle', title: '还没有车辆', hint: '关联加油、保养等账单，自动计算养车成本' },
}

function emptyGearState(term: string, history: boolean, kind: string, categories: GearCategory[]): { art: EmptyArtName; title: string; hint?: string } {
  if (term) return { art: 'search', title: '没有符合条件的装备' }
  if (history) {
    if (kind) {
      const name = categories.find(row => row.id === kind)?.name
      return { art: 'gearHistory', title: name ? `还没有历史「${name}」` : '还没有历史装备' }
    }
    return { art: 'gearHistory', title: '还没有历史装备', hint: '已出售或淘汰的装备会收录在这里' }
  }
  const special = kind ? specialEmptyStates[kind] : undefined
  if (special) return special
  if (kind) {
    const name = categories.find(row => row.id === kind)?.name
    return { art: 'gear', title: name ? `还没有「${name}」装备` : '收藏柜还是空的' }
  }
  return { art: 'gear', title: '收藏柜还是空的' }
}

const views = { collection: '我的收藏', history: '历史装备' }
const sorts = {
  recent: '最近', earliest: '最早', price: '高到低', low: '低到高', daily: '高到低', cheap: '低到高', name: '按名称排序',
}
type Sort = keyof typeof sorts
function sortGroups(history: boolean): [string, Sort[]][] {
  return [[history ? '结束时间' : '购入时间', ['recent', 'earliest']], [history ? '净花费' : '购入价', ['price', 'low']],
    ['日均成本', ['daily', 'cheap']], ['名称', ['name']]]
}

type GearProps = { data: BookData; today: string; notify: (message: string) => void; editBill: (bill: Bill) => void }
type Edit = { item?: GearItem; parent?: GearItem; replace?: GearItem; action?: 'sold' | 'retired' }
function netCost(amount: number, price: (value: number) => string) {
  return (amount < 0 ? '净赚 ' : '净花费 ') + price(Math.abs(amount))
}

function shortMoney(amount: number | bigint, price: (value: number | bigint) => string) {
  const full = price(amount)
  if (full.length <= 10) return full
  const yuan = Number(amount) / 100
  const wan = Number((yuan / 1e4).toFixed(2))
  return '¥' + (Math.abs(wan) >= 10000 ? Number((yuan / 1e8).toFixed(2)) + '亿' : wan + '万')
}

function SummaryAmount({ value, label }: { value: bigint; label: string }) {
  const { compactMoney: price } = useDisplayMoney()
  const [open, setOpen] = useState(false)
  const amount = shortMoney(value, price)
  return <dd style={{ '--digits': Math.max(6, amount.length) } as CSSProperties}>
    {amount === price(value) ? amount : <button type="button" onClick={() => setOpen(true)}>{amount}</button>}
    <DialogPresence>{open && <Sheet title={label} close={() => setOpen(false)} compact>
      <strong className="sheet-scroll gear-exact">{price(value)}</strong>
    </Sheet>}</DialogPresence>
  </dd>
}

function GearArt({ item, category }: { item: GearItem; category: GearCategory }) {
  const { id, palette } = resolveIcon(item.icon ? item : category)
  return <span className="binder-art gear-art" style={{
    '--art-tint': palette.tint, '--art-accent': palette.chart, '--art-ink': palette.ink,
  } as CSSProperties}>
    {item.imageId ? <StoredImage className="binder-cover" style={coverStyle(item.coverCrop)} imageId={item.imageId} alt="" /> : <>
      <span className="binder-watermark"><RecordIcon name={id} size={120} /></span>
      <span className="binder-emblem"><RecordIcon name={id} size={72} /></span>
    </>}
    {item.status !== 'using' && <span className="gear-stamp">{gearStatusLabels[item.status]}</span>}
    <span className="binder-glint" />
  </span>
}

function gameLabel(item: GearItem) {
  return item.platform || '实体游戏'
}

export function Gear({ data, today, notify, editBill, visible }: GearProps & { visible: boolean }) {
  const { compactMoney: price } = useDisplayMoney()
  const [view, setView] = useState<keyof typeof views>('collection')
  const [filter, setFilter] = useState('')
  const [query, setQuery] = useState('')
  const [order, setOrder] = useState<Record<keyof typeof views, Sort>>({ collection: 'recent', history: 'recent' })
  const sort = order[view]
  const [searching, setSearching] = useState(false)
  const searchStart = useRef({ filter: '', scroll: 0 })
  const [panel, setPanel] = useState<'categories' | 'sort'>()
  const [returnTo, setReturnTo] = useState('')
  const [selected, setSelected] = useState('')
  const [edit, setEdit] = useState<Edit>()
  const openEditor = (selection: Edit) => startTransition(() => setEdit(selection))
  const { gear, settings: { gearCategories: categories } } = data
  const kind = categories.find(row => row.id === filter)?.id ?? ''
  const groups = useMemo(() => gearGroups(gear), [gear])
  const byId = useMemo(() => new Map(gear.map(row => [row.id, row])), [gear])
  const carCategory = useMemo(() => vehicleCategory(data.categories), [data.categories])
  const hasVehicles = useMemo(() => gear.some(row => row.kind === 'vehicle'), [gear])
  const carBills = useBillsByCategory(carCategory?.id, '', today, visible && hasVehicles && !!carCategory)
  const costs = useMemo(() => vehicleCosts(data, today, carBills), [data, today, carBills])
  const totals = useMemo(() => gearTotals(gear, costs), [gear, costs])
  const current = byId.get(selected)
  const term = searchKey(query)
  const history = view === 'history'
  const options = sortGroups(history)
  const cards = useMemo(() => (Object.keys(views) as (keyof typeof views)[]).flatMap(section => {
    if (!term && section !== view) return []
    const past = section === 'history'
    const sort = order[section]
    const rows = gear.filter(item => {
      if ((item.status !== 'using') !== past) return false
      if (kind && item.kind !== kind) return false
      if (item.parentId && item.status === 'using') {
        const parent = byId.get(item.parentId)
        if (parent?.status !== 'using' || (!term && (!kind || parent.kind === kind))) return false
      }
      return !term || searchKey([item.name, item.platform, item.note, byId.get(item.parentId ?? '')?.name].join(' ')).includes(term)
    }).map(item => ({ item, metrics: gearMetrics(item, today, groups.get(item.id), costs.get(item.id)?.total) }))
      .sort((a, b) => {
        if (sort === 'price' || sort === 'low') {
          const diff = past ? b.metrics.net - a.metrics.net : b.item.priceFen - a.item.priceFen
          return sort === 'price' ? diff : -diff
        }
        if (sort === 'daily' || sort === 'cheap') return (b.metrics.dailyFen - a.metrics.dailyFen) * (sort === 'daily' ? 1 : -1)
        if (sort === 'name') return a.item.name.localeCompare(b.item.name, 'zh-CN', { numeric: true })
        const date = (item: GearItem) => past ? item.endDate! : item.purchaseDate
        const diff = date(b.item).localeCompare(date(a.item)) || b.item.createdAt.localeCompare(a.item.createdAt)
        return sort === 'recent' ? diff : -diff
      })
    return rows.length ? [{ section, rows, past }] : []
  }), [gear, view, kind, term, byId, today, groups, order, costs])
  function closePanel() { setPanel(undefined) }
  function closeSearch() { setSearching(false); setQuery('') }
  function cancelSearch() {
    closeSearch()
    setFilter(searchStart.current.filter)
    requestAnimationFrame(() => window.scrollTo(0, searchStart.current.scroll))
  }
  useBackHandler(visible && searching, cancelSearch)
  const smallPrice = (value: number) => shortMoney(value, price)
  return <div className="gear-page">
    <P4HeroTitle title="装备">
      <button className="primary-button p4-hero-action" type="button" onClick={() => openEditor({})}>
        <Icon name="plus" size={19} />新增装备
      </button>
    </P4HeroTitle>
    <dl className="gear-summary" aria-label="装备汇总">
      <div><dt>持有装备</dt><dd>{totals.held} <small>件</small></dd></div>
      <div><dt>累计投入</dt><SummaryAmount label="累计投入" value={totals.invested} /></div>
      <div><dt>已回血</dt><SummaryAmount label="已回血" value={totals.recovered} /></div>
    </dl>
    <div className="gear-tools">
      {searching ? <>
        <div className="search-field"><Icon name="search" />
          <input aria-label="搜索装备" autoFocus placeholder="搜索装备、平台、备注" value={query}
            onKeyDown={event => { if (event.key === 'Escape') cancelSearch() }} onChange={event => setQuery(event.target.value)} />
          {query && <button type="button" aria-label="清空搜索" onMouseDown={event => event.preventDefault()}
            onClick={() => setQuery('')}><Icon name="close" /></button>}
        </div>
        <button type="button" className="secondary-button" onClick={cancelSearch}>取消</button>
      </> : <>
        <SwitchTabs label="装备视角" value={view} options={views} onChange={setView} />
        <button type="button" className="icon-button" aria-label="搜索装备" onClick={() => {
          searchStart.current = { filter, scroll: window.scrollY }
          setSearching(true)
        }}><Icon name="search" /></button>
        <button type="button" className="icon-button" aria-label={'排序，' + options.find(([, keys]) => keys.includes(sort))?.[0] + sorts[sort]}
          aria-pressed={sort !== 'recent'} onClick={() => setPanel('sort')}><ArrowsDownUpIcon weight="bold" size={22} /></button>
      </>}
    </div>
    <div className="gear-filter">
      <div role="group" aria-label="装备分类">
        {[{ id: '', name: '全部' }, ...categories].map(row => <button type="button" key={row.id}
          aria-pressed={kind === row.id} onClick={() => setFilter(row.id)}>{row.name}</button>)}
      </div>
      <button type="button" className="icon-button" aria-label="管理装备分类" onClick={() => setPanel('categories')}>
        <Icon name="categories" />
      </button>
    </div>
    {cards.length ? cards.map(({ section, rows, past }) => <section key={section} className="gear-results">
      {(term || kind) && <h3 className="binder-heading">{views[section]} · {rows.length}</h3>}
      <ul className="gear-list" aria-label={views[section]}>
        {rows.map(({ item, metrics: { days, dailyFen, monthlyRunning, current, net, count } }) => {
          const category = categories.find(row => row.id === item.kind) ?? categories[0]
          return <li key={item.id}><button className="gear-card" type="button" onClick={() => { setReturnTo(''); setSelected(item.id) }}>
            <span className="binder-tags">
              <span>{item.kind === 'game' ? gameLabel(item) : category.name}</span>
              {count > 0 ? <b>{count} 配件</b> : item.parentId ? <b>配件</b> : null}
            </span>
            <GearArt item={item} category={category} />
            <strong className="gear-name">{item.name}</strong>
            <span className="gear-price" data-long={past || smallPrice(current).length > 8 || count > 0}>
              {past ? netCost(net, smallPrice) : (count ? '配置 ' : item.kind === 'vehicle' ? '投入 ' : '') + smallPrice(current)}
            </span>
            <span className="gear-metrics">
              {item.endDate && <time dateTime={item.endDate}>{item.endDate}</time>}
              <span>{days} 天</span>
              {!past && (item.kind === 'vehicle' ? <b>{smallPrice(monthlyRunning)}/月</b> : net >= 0 && <b>{smallPrice(dailyFen)}/天</b>)}
            </span>
          </button></li>
        })}
      </ul></section>) : (() => {
      const empty = emptyGearState(term, history, kind, categories)
      return <div className="gear-empty">
        <Empty {...empty} size={108}
          action={term || history ? undefined : { label: '点小电视新增装备', run: () => openEditor({}) }} />
      </div>
    })()}
    <DialogPresence>
      {panel === 'categories' && <GearCategories key="categories" gear={gear} categories={categories} close={closePanel} />}
      {panel === 'sort' && <Sheet key="sort" title="装备排序" close={closePanel} compact>
        <div className="sheet-scroll gear-sort">{options.map(([label, keys]) =>
          <div role="group" aria-label={label} key={label}><strong>{label}</strong>
            {keys.map(key => <button type="button" key={key} aria-pressed={key === sort}
              onClick={() => { setOrder({ ...order, [view]: key }); closePanel() }}>
              {key === sort && <Icon name="check" size={16} />}{sorts[key]}</button>)}
          </div>)}</div>
      </Sheet>}
    </DialogPresence>
    <DialogPresence>{current && <GearDetail key={current.id} item={current} costs={costs.get(current.id)} parts={groups.get(current.id) ?? []}
      parent={byId.get(current.parentId ?? '')} data={data} today={today} notify={notify} editBill={editBill}
      open={id => { setReturnTo(current.parentId ? '' : current.id); setSelected(id) }}
      restored={() => { setView('collection'); setFilter(''); closeSearch() }}
      edit={openEditor} close={() => { setSelected(returnTo); setReturnTo('') }} />}</DialogPresence>
    <DialogPresence>{edit && <GearEditor key="editor" {...edit} editBill={editBill} data={data} today={today} notify={notify}
      kind={edit.replace?.kind ?? kind} close={() => setEdit(undefined)}
      saved={item => {
        setReturnTo('')
        if (edit.parent || edit.item?.parentId) setSelected(edit.parent?.id ?? edit.item?.parentId ?? returnTo)
        else if (!edit.item) {
          closeSearch()
          setView('collection')
          if (kind !== item.kind) setFilter('')
          setSelected(item.id)
        } else if (edit.action) setSelected('')
      }} />}</DialogPresence>
  </div>
}

function GearDetail({ data, today, item, parts, parent, costs, close, open, edit, notify, editBill, restored }: GearProps & {
  costs?: VehicleCosts; restored: () => void; item: GearItem; parts: GearItem[]; parent?: GearItem; close: () => void; open: (id: string) => void; edit: (options: Edit) => void
}) {
  const { compactMoney: price, privacy } = useDisplayMoney()
  const repository = useRepository()
  const task = useAction()
  const [menu, setMenu] = useState<'more' | 'restore' | 'delete' | 'purchase' | 'sale'>()
  const [unlink, setUnlink] = useState<Bill>()
  const [adding, setAdding] = useState(false)
  const categories = data.settings.gearCategories
  const category = categories.find(row => row.id === item.kind) ?? categories[0]
  const bundled = parent && parent.status !== 'using' && item.status === 'using'
  const active = !bundled && item.status === 'using'
  const [expense, setExpense] = useState('')
  const [monthOnly, setMonthOnly] = useState(false)
  const vehicle = item.kind === 'vehicle'
  const [showHistory, setShowHistory] = useState(false)
  const installed = parts.filter(part => part.status === 'using').sort((a, b) => b.purchaseDate.localeCompare(a.purchaseDate))
  const previous = parts.filter(part => part.status !== 'using').sort((a, b) => b.endDate!.localeCompare(a.endDate!))
  const { groups, total } = useMemo(() => vehicleExpenses(costs, monthOnly ? today.slice(0, 7) : undefined), [costs, monthOnly, today])
  const assembled = item.kind === 'computer' && !item.priceFen
  const { days, net, dailyFen, monthlyRunning, current, count } = gearMetrics(item, bundled ? parent.endDate ?? today : today, parts, costs?.total)
  const linkedIds = useMemo(
    () => [...(item.purchaseBillIds ?? []), ...(item.soldBillId ? [item.soldBillId] : [])],
    [item.purchaseBillIds, item.soldBillId],
  )
  const linkedBills = useBillsByIds(linkedIds)
  const purchases = useMemo(
    () => (item.purchaseBillIds ?? []).flatMap(id => { const row = linkedBills.get(id); return row ? [row] : [] }).sort((a, b) => a.date < b.date ? -1 : a.date > b.date ? 1 : 0),
    [item.purchaseBillIds, linkedBills],
  )
  const sale = item.soldBillId ? linkedBills.get(item.soldBillId) : undefined
  const links = sale ? [...purchases, sale] : purchases
  const hasFacts = parts.length > 0 || assembled || vehicle || !!item.note
  const restoreLabel = item.status === 'sold' ? '撤销出售' : '恢复持有'
  const parents = new Set(data.gear.map(row => row.parentId))
  const candidates = adding ? data.gear.filter(row => row.id !== item.id && row.status === 'using' && !row.parentId
    && !parents.has(row.id) && row.kind === 'hardware') : []
  function move(part: GearItem, parentId?: string) {
    void task.run(async () => {
      await repository.saveGear({ ...part, parentId }, { existingId: part.id })
      if (!parentId && parent) open(parent.id)
      setAdding(false)
      notify(parentId ? '已加入组合' : '已移回收藏柜')
    })
  }
  function partRow(part: GearItem) {
    const mounted = part.status === 'using'
    const label = mounted && !active ? '随整机' + gearStatusLabels[item.status] : gearStatusLabels[part.status]
    return <button type="button" className="record-row" key={part.id} onClick={() => open(part.id)}>
      <IconBadge appearance={part.icon ? part : categories.find(row => row.id === part.kind)} size={30} />
      <span className="row-copy"><strong>{part.name}</strong>
        <small>{(!mounted || !active) && label + ' · '}{mounted && !active ? item.endDate : part.endDate ?? part.purchaseDate}</small>
      </span>
      <b>{mounted ? price(part.priceFen) : netCost(part.priceFen - (part.soldFen ?? 0), price)}</b>
      <Icon name="caret-right" size={15} />
    </button>
  }
  function record(label: string, date: string, amount?: number, bill?: Bill) {
    const income = label === '出售'
    const category = data.categories.find(row => row.id === bill?.categoryId)
    const note = bill?.note && bill.note !== item.name && bill.note !== item.name + '回血' ? bill.note : ''
    const linkable = amount !== undefined && !bundled
    const interactive = !!bill || linkable
    const Row = interactive ? 'button' : 'div'
    return <Row key={bill?.id ?? label} className="record-row gear-record" data-type={income ? 'income' : 'expense'}
      onClick={interactive ? () => bill ? editBill(bill) : setMenu(income ? 'sale' : 'purchase') : undefined}>
      <img className="ledger-row-mark" data-mark={income ? 'sale' : 'purchase'} src={gearIcon} alt="" />
      <span className="row-copy"><strong>{label}{category && ' · ' + category.name}</strong><small>{date}{note && ' · ' + note}</small></span>
      {amount !== undefined && <b className="row-money" data-long={price(amount).length > 9 || undefined}>
        {bill && !privacy && (income ? '+' : '−')}{price(amount)}</b>}
      {bill ? <Icon name="caret-right" size={16} /> : linkable && <span className="gear-attach">关联</span>}
    </Row>
  }
  return <>
    <Sheet title={parent ? '配件详情' : vehicle ? '车辆详情' : '装备详情'} close={close} busy={task.busy}>
      <div className="sheet-scroll gear-fields gear-detail">
        {parent && <button type="button" className="gear-parent" onClick={() => open(parent.id)}>
          <Icon name="arrow-left" size={17} />{parent.name}</button>}
        <GearArt item={item} category={category} />
        <div className="gear-headline">
          <small>{category.name}{item.kind === 'game' && ' · ' + gameLabel(item)}{bundled && ' · 随整机' + gearStatusLabels[parent.status]}</small>
          <h3>{item.name}</h3>
          <strong>{bundled ? price(item.priceFen) : vehicle && active ? '累计投入 ' + price(current) : netCost(net, price)}</strong>
          <p>持有 {days} 天{!vehicle && !bundled && net >= 0 && ' · 日均 ' + price(dailyFen)}</p>
        </div>
        {hasFacts && <div className="gear-facts">
          {assembled && <p><span>组装日期</span><b>{item.purchaseDate}</b></p>}
          {!!parts.length && <p><span>{active ? '当前配置价' : '最终配置价'}</span><b>{price(current)}</b></p>}
          {vehicle && <>
            <p><span>购车总价 · {item.purchaseDate}</span><b>{price(item.priceFen)}</b></p>
            <p><span>累计用车</span><b>{price(costs?.total ?? 0)}</b></p>
            <p><span>月均用车</span><b>{price(monthlyRunning)}</b></p>
          </>}
          {item.note && <p>{item.note}</p>}
        </div>}
        {vehicle && <section className="vehicle-costs">
          <div className="binder-section-heading">
            <h4 className="binder-heading">用车支出</h4>
            <SwitchTabs label="用车时间" options={{ all: '全部', month: '本月' }} value={monthOnly ? 'month' : 'all'}
              onChange={value => { setExpense(''); setMonthOnly(value === 'month') }} />
          </div>
          <div className="gear-rows">
            {!groups.length && <p className="empty-inline">
              <EmptyArt art="gearVehicle" size={50} />{monthOnly ? '本月没有用车支出' : '还没有用车支出'}
            </p>}
            {monthOnly && !!groups.length && <p>本月合计 <b>{price(total)}</b></p>}
            {groups.map(group => <div key={group.name}>
              <button className="record-row" type="button" aria-expanded={expense === group.name}
                onClick={() => setExpense(expense === group.name ? '' : group.name)}>
                <RecordIcon name={group.icon ?? 'car'} size={32} />
                <span className="row-copy"><strong>{group.name}</strong><small>{group.bills.length} 笔</small></span>
                <b>{price(group.amount)}</b><Icon name={expense === group.name ? 'caret-down' : 'caret-right'} size={16} />
              </button>
              {expense === group.name && group.bills.map(row =>
                <button className="record-row" type="button" key={row.id} onClick={() => editBill(row)}>
                  <span className="row-copy"><strong>{row.note || group.name}</strong><small>{row.date}</small></span>
                  <b>{price(row.amountFen)}</b><Icon name="caret-right" size={15} />
                </button>)}
            </div>)}
          </div>
        </section>}
        {!parent && item.kind === 'computer' && (active || parts.length > 0) && <section className="gear-parts">
          <div className="binder-section-heading">
            <h4 className="binder-heading">{active ? '在用配件' : '随整机配件'} · {count}</h4>
            {active && <button className="binder-all" type="button" onClick={() => setAdding(true)}><Icon name="plus" size={16} />添加配件</button>}
          </div>
          {!!installed.length && <div className="gear-rows">{installed.map(partRow)}</div>}
          {!!previous.length && <div className="gear-rows">
            <button className="record-row" type="button" aria-expanded={showHistory} onClick={() => setShowHistory(!showHistory)}>
              <Icon name={showHistory ? 'caret-down' : 'caret-right'} size={16} /><strong>历史配件 · {previous.length}</strong>
            </button>
            {showHistory && previous.map(partRow)}
          </div>}
        </section>}
        {((!vehicle && !assembled) || purchases.length > 0 || item.endDate) && <section className="gear-records">
          <h4 className="binder-heading">收支记录</h4>
          <div className="ledger-days">
            {purchases.length ? purchases.map(bill => record('购入', bill.date, bill.amountFen, bill))
              : !vehicle && !assembled && record(parts.length ? '基础价' : '购入', item.purchaseDate, item.priceFen)}
            {item.endDate && record(item.status === 'sold' ? '出售' : '淘汰', item.endDate, item.soldFen, sale)}
          </div>
        </section>}
        {parent && active && <div className="gear-field-pair">
          <button className="secondary-button" type="button" disabled={task.busy} onClick={() => move(item)}>移出组合</button>
          <button className="secondary-button" type="button" onClick={() => edit({ parent, replace: item })}>更换配件</button>
        </div>}
        {task.error && !adding && <p className="form-error" role="alert">{task.error}</p>}
      </div>
      {!bundled && <footer className="sheet-footer">
        <button className="icon-button" type="button" aria-label="更多装备操作" onClick={() => setMenu('more')}><Icon name="more" /></button>
        <button className={active ? 'secondary-button' : 'primary-button'} type="button" onClick={() => edit({ item })}>编辑</button>
        {active && <button className="primary-button" type="button" onClick={() => edit({ item, action: 'sold' })}>出售</button>}
      </footer>}
    </Sheet>
    <DialogPresence>
      {menu === 'more' && <Sheet key="more" title="更多操作" compact close={() => setMenu(undefined)}>
        <div className="sheet-scroll gear-fields">
          {active ? <button className="secondary-button" onClick={() => { setMenu(undefined); edit({ item, action: 'retired' }) }}>淘汰装备</button>
            : parent && parent.status !== 'using' ? null : <button className="secondary-button" onClick={() => setMenu('restore')}>{restoreLabel}</button>}
          {vehicle && !purchases.length && <button className="secondary-button" onClick={() => setMenu('purchase')}>关联购车账单</button>}
          {links.map(row => <button key={row.id} className="secondary-button" onClick={() => { setMenu(undefined); setUnlink(row) }}>
            解除{row.type === 'income' ? '出售' : '购入'}账单关联{purchases.length > 1 && ' · ' + row.date}</button>)}
          <button className="secondary-button danger-text" onClick={() => setMenu('delete')}>删除装备</button>
        </div>
      </Sheet>}
      {menu === 'delete' && <Confirm key="delete" title="删除装备？" description={<>
        <strong>{item.name}</strong>{!!links.length && ' · 保留关联账单'}{parts.length > 0 && <><br />配件将按各自状态回到收藏或历史。</>}
      </>} actionLabel="删除装备" close={() => setMenu(undefined)} action={async () => {
        await repository.deleteGear(item.id); close(); notify('装备已删除')
      }} />}
      {menu === 'restore' && <Confirm key="restore" title={restoreLabel + '？'} description={<>
        <strong>{item.name}</strong>{count > 0 && '及随整机处理的 ' + count + ' 件配件'}将回到我的收藏。{sale && '原收入账单将保留并解除关联。'}
      </>} actionLabel="恢复持有" close={() => setMenu(undefined)} action={async () => {
        await repository.saveGear({ ...item, status: 'using', endDate: undefined, soldFen: undefined }, { existingId: item.id })
        restored(); notify('已恢复持有')
      }} />}
      {unlink && <Confirm key="unlink" title="解除账单关联？" description={unlink.date + ' · ' + price(unlink.amountFen) + '，保留装备和原账单。'}
        actionLabel="解除关联" close={() => setUnlink(undefined)} action={async () => {
          await repository.saveGear(item, { existingId: item.id, unlinkId: unlink.id })
        }} />}
      {(menu === 'sale' || menu === 'purchase') && <LinkRecord key={menu} data={data} today={today} sale={menu === 'sale'}
        item={item} close={() => setMenu(undefined)} />}
    </DialogPresence>
    <DialogPresence>{adding && <Sheet key="parts" title="添加配件" close={() => setAdding(false)} busy={task.busy} compact>
      <div className="sheet-scroll gear-fields">
        <button type="button" className="primary-button" onClick={() => { setAdding(false); edit({ parent: item }) }}><Icon name="plus" />录入新配件</button>
        {task.error && <p role="alert" className="form-error">{task.error}</p>}
        {!!candidates.length && <h4>从收藏柜加入</h4>}
        {candidates.map(row => <button type="button" disabled={task.busy} className="record-row" key={row.id} onClick={() => move(row, item.id)}>
          <span className="row-copy"><strong>{row.name}</strong><small>{row.purchaseDate}</small></span>{price(row.priceFen)}<Icon name="plus" />
        </button>)}
      </div>
    </Sheet>}</DialogPresence>
  </>
}

function LinkRecord({ item, data, today, sale, close }: {
  item: GearItem; data: BookData; today: string; sale: boolean; close: () => void
}) {
  const repository = useRepository()
  const task = useAction()
  const { compactMoney } = useDisplayMoney()
  const [picking, setPicking] = useState(false)
  const [chosen, setChosen] = useState<Bill>()
  const amount = sale ? item.soldFen! : item.priceFen
  const date = sale ? item.endDate! : item.purchaseDate
  const direction = sale ? '收入' : '支出'
  return <>
    <Sheet title={sale ? '关联出售账单' : '关联购入账单'} compact busy={task.busy} close={close}>
      <div className="sheet-scroll gear-fields">
        <strong>{item.name} · {date} · {compactMoney(amount)}</strong>
        <button className="secondary-button" onClick={() => startTransition(() => setPicking(true))}>
          <Icon name="receipt" />{chosen ? chosen.date + ' · ' + compactMoney(chosen.amountFen) : '选择已有' + direction}
        </button>
        {chosen && (sale || item.kind !== 'vehicle') && (amount !== chosen.amountFen || date !== chosen.date) &&
          <p>装备的{sale ? '出售' : '购入'}金额和日期将按所选账单更新。</p>}
        {task.error && <p className="form-error" role="alert">{task.error}</p>}
        {(chosen || amount > 0) && <button className="primary-button" disabled={task.busy} onClick={() => void task.run(async () => {
          await repository.saveGear(item, { existingId: item.id, billId: chosen?.id, syncSale: !chosen && sale, syncPurchase: !chosen && !sale })
          close()
        })}>{chosen ? '确认关联' : '新增一笔' + direction}</button>}
      </div>
    </Sheet>
    <DialogPresence>{picking && <GearBillPicker data={data} sale={sale} today={today} close={() => setPicking(false)}
      pick={bill => { setChosen(bill); setPicking(false); task.clearError() }} />}</DialogPresence>
  </>
}
