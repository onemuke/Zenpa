import { useDisplayMoney } from '../native/preferences'
import { StoredImage } from '../ui/StoredImage'
import { coverStyle } from '../ui/CoverEditor'
import { useMemo, useState, type CSSProperties } from 'react'
import { gearGroups, gearMetrics, gearStatusLabels, gearTotals, vehicleCosts } from '../data/gear'
import { searchKey } from '../data/global-search'
import { resolveIcon } from '../data/icon-catalog'
import type { Bill, GearCategory, GearItem, Snapshot } from '../data/model'
import { DialogPresence } from '../ui/animation'
import { Empty, Sheet, useAction } from '../ui/controls'
import { Icon, IconBadge, RecordIcon } from '../ui/icons'
import { P4HeroTitle, SwitchTabs } from '../ui/p4'
import { useRepository } from '../ui/RepositoryProvider'
import { GearEditor } from './GearEditor'
import { GearCategories } from './GearCategories'

const views = { collection: '我的收藏', history: '历史装备' }
const sorts = { recent: '最近购入', earliest: '最早购入', price: '购入价最高', daily: '日均成本最高', name: '名称顺序' }
type GearProps = { data: Snapshot; today: string; notify: (message: string) => void; editBill?: (bill: Bill) => void }
type Edit = { item?: GearItem; parent?: GearItem; replace?: GearItem; action?: 'sold' | 'retired' }
function netCost(amount: number, price: (value: number) => string) {
  return (amount < 0 ? '赚了 ' : '净花费 ') + price(Math.abs(amount))
}

function SummaryAmount({ value }: { value: bigint }) {
  const { compactMoney: price } = useDisplayMoney()
  const amount = price(value)
  return <dd style={{ '--digits': Math.max(6, amount.length) } as CSSProperties}>{amount}</dd>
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

export function Gear({ data, today, notify, editBill }: GearProps) {
  const { compactMoney: price } = useDisplayMoney()
  const [view, setView] = useState<keyof typeof views>('collection')
  const [filter, setFilter] = useState('')
  const [query, setQuery] = useState('')
  const [sort, setSort] = useState<keyof typeof sorts>('recent')
  const [searching, setSearching] = useState(false)
  const [panel, setPanel] = useState<'categories' | 'sort'>()
  const [returnTo, setReturnTo] = useState('')
  const [selected, setSelected] = useState('')
  const [edit, setEdit] = useState<Edit>()
  const { gear, settings: { gearCategories: categories } } = data
  const kind = categories.find(row => row.id === filter)?.id ?? ''
  const groups = useMemo(() => gearGroups(gear), [gear])
  const byId = useMemo(() => new Map(gear.map(row => [row.id, row])), [gear])
  const costs = useMemo(() => vehicleCosts(data, today), [data, today])
  const totals = useMemo(() => gearTotals(gear, costs), [gear, costs])
  const current = byId.get(selected)
  const term = searchKey(query)
  const history = view === 'history'
  const cards = useMemo(() => gear.filter(item => {
    if ((item.status !== 'using') !== history) return false
    if (kind && item.kind !== kind) return false
    if (item.parentId && item.status === 'using') {
      const parent = byId.get(item.parentId)
      if (parent?.status !== 'using' || (!term && (!kind || parent.kind === kind))) return false
    }
    return !term || searchKey([item.name, item.platform, item.note].join(' ')).includes(term)
  }).map(item => ({ item, metrics: gearMetrics(item, today, groups.get(item.id), costs.get(item.id)?.total) }))
    .sort((a, b) => {
      if (sort === 'price') return b.metrics.current - a.metrics.current
      if (sort === 'daily') return b.metrics.dailyFen - a.metrics.dailyFen
      if (sort === 'name') return a.item.name.localeCompare(b.item.name, 'zh-CN')
      const order = b.item.purchaseDate.localeCompare(a.item.purchaseDate) || b.item.createdAt.localeCompare(a.item.createdAt)
      return sort === 'recent' ? order : -order
    }), [gear, history, kind, term, byId, today, groups, sort, costs])
  function closePanel() { setPanel(undefined) }
  function closeSearch() { setSearching(false); setQuery('') }
  return <div className="gear-page">
    <P4HeroTitle title="装备">
      <button className="primary-button p4-hero-action" type="button" onClick={() => setEdit({})}>
        <Icon name="plus" size={19} />新增装备
      </button>
    </P4HeroTitle>
    <dl className="gear-summary" aria-label="装备汇总">
      <div><dt>持有装备</dt><dd>{totals.held} <small>件</small></dd></div>
      <div><dt>累计投入</dt><SummaryAmount value={totals.invested} /></div>
      <div><dt>已回血</dt><SummaryAmount value={totals.recovered} /></div>
    </dl>
    <div className="gear-tools">
      <SwitchTabs label="装备视角" value={view} options={views} onChange={setView} />
      <button type="button" className="icon-button" aria-label="搜索装备" aria-pressed={searching}
        onClick={() => searching ? closeSearch() : setSearching(true)}><Icon name="search" /></button>
      <button type="button" className="icon-button" aria-label={'排序，' + sorts[sort]} aria-pressed={sort !== 'recent'}
        onClick={() => setPanel('sort')}><Icon name="filter" /></button>
    </div>
    {searching && <label className="search-field"><Icon name="search" />
      <input type="search" autoFocus placeholder="搜索名称、平台、备注" value={query} onChange={e => setQuery(e.target.value)} />
      <button type="button" className="icon-button" aria-label="关闭搜索" onClick={closeSearch}><Icon name="close" /></button>
    </label>}
    <div className="gear-filter">
      <div role="group" aria-label="装备分类">
        {[{ id: '', name: '全部' }, ...categories].map(row => <button type="button" key={row.id}
          aria-pressed={kind === row.id} onClick={() => setFilter(row.id)}>{row.name}</button>)}
      </div>
      <button type="button" className="icon-button" aria-label="管理装备分类" onClick={() => setPanel('categories')}>
        <Icon name="categories" />
      </button>
    </div>
    {cards.length ? <ul className="gear-list" aria-label={views[view]}>
      {cards.map(({ item, metrics: { days, dailyFen, current, net, count } }) => {
        const category = categories.find(row => row.id === item.kind) ?? categories[0]
        return <li key={item.id}><button className="gear-card" type="button" onClick={() => { setReturnTo(''); setSelected(item.id) }}>
          <span className="binder-tags">
            <span>{item.kind === 'game' ? gameLabel(item) : category.name}</span>
            {count > 0 ? <b>{count} 配件</b> : item.parentId ? <b>配件</b> : null}
          </span>
          <GearArt item={item} category={category} />
          <strong className="gear-name">{item.name}</strong>
          <span className="gear-price" data-long={price(history ? net : current).length > (history ? 8 : 11)}>
            {history ? netCost(net, price) : price(current)}
          </span>
          <span className="gear-metrics"><span>{days} 天</span><b>{dailyFen < 0 ? '日赚 ' : ''}{price(Math.abs(dailyFen))}{dailyFen >= 0 && '/天'}</b></span>
        </button></li>
      })}
    </ul> : <div className="gear-empty">
      <Empty icon={<RecordIcon name="sparkles" size={28} />} title={term || kind ? '没有符合条件的装备' : history ? '还没有历史装备' : '收藏柜还是空的'} />
    </div>}
    <DialogPresence>
      {panel === 'categories' && <GearCategories key="categories" categories={categories} close={closePanel} />}
      {panel === 'sort' && <Sheet key="sort" title="装备排序" close={closePanel} compact>
        <div className="sheet-scroll">{(Object.keys(sorts) as (keyof typeof sorts)[]).map(key =>
          <button type="button" className="record-row" key={key} aria-pressed={key === sort}
            onClick={() => { setSort(key); closePanel() }}>{sorts[key]}{key === sort && <Icon name="check" />}</button>)}</div>
      </Sheet>}
    </DialogPresence>
    <DialogPresence>{current && <GearDetail key={current.id} item={current} parts={groups.get(current.id) ?? []}
      parent={byId.get(current.parentId ?? '')} data={data} today={today} notify={notify} editBill={editBill}
      open={id => { setReturnTo(current.parentId ? '' : current.id); setSelected(id) }}
      edit={setEdit} close={() => { setSelected(returnTo); setReturnTo('') }} />}</DialogPresence>
    <DialogPresence>{edit && <GearEditor key="editor" {...edit} data={data} today={today} notify={notify}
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

function GearDetail({ data, today, item, parts, parent, close, open, edit, notify, editBill }: GearProps & {
  item: GearItem; parts: GearItem[]; parent?: GearItem; close: () => void; open: (id: string) => void; edit: (options: Edit) => void
}) {
  const { compactMoney: price, money } = useDisplayMoney()
  const repository = useRepository()
  const task = useAction()
  const [adding, setAdding] = useState(false)
  const categories = data.settings.gearCategories
  const category = categories.find(row => row.id === item.kind) ?? categories[0]
  const bundled = parent && parent.status !== 'using' && item.status === 'using'
  const active = !bundled && item.status === 'using'
  const [expense, setExpense] = useState('')
  const [monthOnly, setMonthOnly] = useState(false)
  const [route, setRoute] = useState('')
  const costs = useMemo(() => item.kind === 'vehicle' ? vehicleCosts(data, today).get(item.id) : undefined, [data, today, item])
  const groups = [...(costs?.groups ?? [])].map(([name, group]) => {
    const bills = group.bills.filter(row => !monthOnly || row.date.startsWith(today.slice(0, 7)))
    const routes = new Map<string, number>()
    if (name === '高速费') {
      for (const row of bills) if (row.note) routes.set(row.note, (routes.get(row.note) ?? 0) + 1)
    }
    return { name, bills, routes, amount: bills.reduce((sum, row) => sum + row.amountFen, 0) }
  }).filter(group => group.bills.length).sort((a, b) => b.amount - a.amount)
  const { days, net, dailyFen, current, count } = gearMetrics(item, bundled ? parent.endDate ?? today : today, parts, costs?.total)
  const links = data.bills.filter(row => item.purchaseBillIds?.includes(row.id) || row.id === item.soldBillId)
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
  return <>
    <Sheet title={parent ? '配件详情' : '装备详情'} close={close} busy={task.busy}>
      <div className="sheet-scroll gear-fields gear-detail">
        {parent && <button type="button" className="gear-parent" onClick={() => open(parent.id)}>
          <Icon name="arrow-left" size={17} />{parent.name}</button>}
        <GearArt item={item} category={category} />
        <div className="gear-headline">
          <small>{category.name}{item.kind === 'game' && ' · ' + gameLabel(item)}{bundled && ' · 随整机' + gearStatusLabels[parent.status]}</small>
          <h3>{item.name}</h3>
          <strong>{bundled ? price(item.priceFen) : netCost(net, price)}</strong>
          <p>持有 {days} 天{!bundled && ' · ' + (dailyFen < 0 ? '日赚 ' : '日均 ') + money(Math.abs(dailyFen))}</p>
        </div>
        <div className="gear-facts">
          {!!parts.length && !item.priceFen ? <p>组装 · {item.purchaseDate}</p>
            : <p><span>{parts.length ? '基础价' : item.kind === 'vehicle' ? '成交价' : '购入'} · {item.purchaseDate}</span><b>{price(item.priceFen)}</b></p>}
          {!!parts.length && <p><span>{active ? '当前配置' : '最终配置'} · {count} 件配件</span><b>{price(current)}</b></p>}
          {item.kind === 'vehicle' && <p><span>累计用车</span><b>{price(costs?.total ?? 0)}</b></p>}
          {item.endDate && <p><span>{gearStatusLabels[item.status]} · {item.endDate}</span>
            {item.soldFen !== undefined && <b>{price(item.soldFen)}</b>}</p>}
          {item.note && <p>{item.note}</p>}
        </div>
        {costs && <section className="gear-facts vehicle-costs">
          <div className="binder-section-heading">
            <h4>用车明细</h4>
            <div className="segmented">
              {['全部', '本月'].map((name, index) => <button type="button" key={name} aria-pressed={monthOnly === !!index}
                onClick={() => { setRoute(''); setMonthOnly(!!index) }}>{name}</button>)}
            </div>
          </div>
          {!groups.length && <p>本月没有用车支出</p>}
          {groups.map(group => <div key={group.name}>
            <button className="record-row" type="button" aria-expanded={expense === group.name}
              onClick={() => { setRoute(''); setExpense(expense === group.name ? '' : group.name) }}>
              <span className="row-copy"><strong>{group.name}</strong><small>{group.bills.length} 笔</small></span>
              <b>{price(group.amount)}</b><Icon name={expense === group.name ? 'caret-down' : 'caret-right'} size={16} />
            </button>
            {expense === group.name && group.routes.size > 0 && <div className="item-chips">
              {[...group.routes].map(([name, count]) => <button type="button" key={name} aria-pressed={route === name}
                onClick={() => setRoute(route === name ? '' : name)}><span>{name} · {count} 次</span></button>)}
            </div>}
            {expense === group.name && group.bills.filter(row => !route || row.note === route).sort((a, b) => b.date.localeCompare(a.date)).map(row =>
              <button className="record-row" type="button" key={row.id} onClick={() => editBill?.(row)}>
                <span className="row-copy"><strong>{row.note || group.name}</strong><small>{row.date}</small></span>
                <b>{price(row.amountFen)}</b><Icon name="caret-right" size={15} />
              </button>)}
          </div>)}
        </section>}
        {!parent && item.kind === 'computer' && (active || parts.length > 0) && <section>
          <div className="binder-section-heading">
            <h4 className="binder-heading">组合配件</h4>
            {active && <button className="binder-all" type="button" onClick={() => setAdding(true)}><Icon name="plus" size={16} />添加配件</button>}
          </div>
          {[...parts].sort((a, b) => Number(b.status === 'using') - Number(a.status === 'using') || b.purchaseDate.localeCompare(a.purchaseDate)).map(part =>
            <button type="button" className="record-row" key={part.id} onClick={() => open(part.id)}>
              <IconBadge appearance={part.icon ? part : categories.find(row => row.id === part.kind)} />
              <span className="row-copy"><strong>{part.name}</strong><small>{part.status === 'using' ? part.purchaseDate : gearStatusLabels[part.status] + ' · ' + netCost(part.priceFen - (part.soldFen ?? 0), price)}</small></span>
              <b>{price(part.priceFen)}</b><Icon name="caret-right" size={15} />
            </button>)}
        </section>}
        {links.length > 0 && <section className="gear-facts">
          <h4>关联账单</h4>
          {links.map(row => editBill ? <button type="button" className="record-row gear-linked-bill" key={row.id} onClick={() => editBill(row)}>
            <span className="row-copy">
              <strong>{row.note || data.categories.find(c => c.id === row.categoryId)?.name}</strong>
              <small>{row.date} · {data.categories.find(c => c.id === row.categoryId)?.name}</small>
            </span>
            <b>{row.type === 'income' ? '+' : '−'}{price(row.amountFen)}</b>
            <Icon name="caret-right" size={15} />
          </button> : <p key={row.id}><span>{row.date} · {data.categories.find(c => c.id === row.categoryId)?.name}</span>
            <b>{row.type === 'income' ? '+' : '−'}{price(row.amountFen)}</b></p>)}
        </section>}
        {parent && active && <div className="gear-field-pair">
          <button className="secondary-button" type="button" disabled={task.busy} onClick={() => move(item)}>移出组合</button>
          <button className="secondary-button" type="button" onClick={() => edit({ parent, replace: item })}>更换配件</button>
        </div>}
        {task.error && !adding && <p className="form-error" role="alert">{task.error}</p>}
      </div>
      {!bundled && <footer className="sheet-footer">
        <button className="secondary-button" type="button" onClick={() => edit({ item })}>编辑</button>
        {active && <button className="secondary-button" type="button" onClick={() => edit({ item, action: 'retired' })}>淘汰</button>}
        {active && <button className="primary-button" type="button" onClick={() => edit({ item, action: 'sold' })}>出售</button>}
      </footer>}
    </Sheet>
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
