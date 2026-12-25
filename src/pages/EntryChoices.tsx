import { PeriodPicker } from './ContractPayments'
import { foregroundTimeout } from '../native/foreground'
import { useDisplayMoney } from '../native/preferences'
import { StoredImage } from '../ui/StoredImage'
import { lazy, Suspense, useEffect, useState } from 'react'
import { gearGroups, gearMetrics } from '../data/gear'
import { searchKey } from '../data/global-search'
import { type BookData, type Period, type Template } from '../data/model'
import { templateIcon, type EntryLink } from '../data/quick-entry'
import { upcomingTickets } from '../data/subscriptions'
import { Empty, Sheet } from '../ui/controls'
import { Icon, IconBadge } from '../ui/icons'

const Templates = lazy(() => import('./Templates').then(module => ({ default: module.Templates })))

type TemplateChoices = {
  templates: Template[]; data: BookData; select: (item: Template) => void; busy: boolean
}

export function EntryTemplateSheet({ close, error, ...choices }: TemplateChoices & { close: () => void; error?: string }) {
  const [managing, setManaging] = useState(!choices.templates.length)
  const [notice, setNotice] = useState<{ text: string }>()
  useEffect(() => {
    if (!notice) return
    return foregroundTimeout(() => setNotice(undefined), 1800)
  }, [notice])

  function back() {
    if (managing && choices.templates.length) {
      setNotice(undefined)
      setManaging(false)
    } else close()
  }

  return <Sheet title={managing ? '记账模板' : '模板速记'} compact fullHeight={managing} busy={choices.busy} close={back}
    headingAction={<button type="button" className="binder-all template-settings" aria-label="模板设置"
      disabled={choices.busy} onClick={() => setManaging(true)}><Icon name="settings" size={18} />设置</button>}>
    {managing ? <div className="sheet-scroll entry-template-settings" data-profile-section="templates">
      <Suspense fallback={null}><Templates data={choices.data} back={back} backLabel={choices.templates.length ? '模板速记' : ''}
        notify={text => setNotice({ text })} /></Suspense>
      {notice && <div className="toast-anchor"><div className="toast" role="status">{notice.text}</div></div>}
    </div> : <div className="sheet-scroll entry-all-templates">
      <EntryTemplates {...choices} />
      {error && <p className="form-error" role="alert">{error}</p>}
    </div>}
  </Sheet>
}

export function EntryTemplates({ templates, data, select, busy }: TemplateChoices) {
  const { compactMoney, privacy } = useDisplayMoney()
  return <div className="editor-template-list" role="group" aria-label="模板速记">
    {templates.map(row => {
      const instant = !!(row.fixedAmount && row.amountFen)
      const amount = row.amountFen ? privacy ? '••••' : (row.type === 'income' ? '+' : '−') + compactMoney(row.amountFen) : '填金额'
      return <button type="button" key={row.id} title={row.name} data-type={row.type}
        aria-label={row.name + '，' + amount + (instant ? '，一键入账' : '，确认后入账')}
        disabled={busy} onClick={() => select(row)}>
        <IconBadge appearance={{ icon: templateIcon(row, data.categories.find(item => item.id === row.categoryId)) }}
          className="editor-template-icon" size={25} />
        <strong>{row.name}</strong>
        <span className="editor-template-price">
          <b style={{ fontSize: `clamp(.68rem, ${138 / amount.length}cqi, 1rem)` }}>{amount}</b>
          <Icon name={instant ? 'lightning' : 'edit'} active={instant} size={15} />
        </span>
      </button>
    })}
  </div>
}

type ChoiceProps = {
  data: BookData; today: string; select: (link: EntryLink) => void; close: () => void; direct: () => void
}

export function SaleChoices({ data, today, select, close, direct }: ChoiceProps) {
  const { compactMoney } = useDisplayMoney()
  const [query, setQuery] = useState('')
  const { gear } = data
  const groups = gearGroups(gear)
  const owned = new Map(gear.filter(row => row.status === 'using').map(row => [row.id, row]))
  const term = searchKey(query)
  const rows = [...owned.values()].filter(row => (!row.parentId || owned.has(row.parentId))
    && searchKey([row.name, row.platform, owned.get(row.parentId ?? '')?.name].join(' ')).includes(term))
    .sort((a, b) => b.purchaseDate.localeCompare(a.purchaseDate))
  return <Sheet title="选择出售装备" compact close={close}>
    <div className="sheet-scroll entry-choice">
      <label className="search-field"><Icon name="search" />
        <input type="search" placeholder="搜索装备或配件" value={query} onChange={e => setQuery(e.target.value)} />
      </label>
      {rows.map(gear => {
        const { current, count } = gearMetrics(gear, today, groups.get(gear.id))
        const parent = owned.get(gear.parentId ?? '')
        return <button type="button" className="record-row" key={gear.id} onClick={() => select({ type: 'sale', gear })}>
          {gear.imageId ? <StoredImage imageId={gear.imageId} className="subscription-cover-thumb" alt="" />
            : <IconBadge appearance={gear.icon ? gear : data.settings.gearCategories.find(row => row.id === gear.kind)} />}
          <span className="row-copy"><strong>{gear.name}</strong>
            <small>{parent && parent.name + ' · '}{gear.platform && gear.platform + ' · '}{gear.purchaseDate}
              {count > 0 && ' · 含 ' + count + ' 件配件'}</small></span>
          <b>{compactMoney(current)}</b><Icon name="caret-right" size={15} />
        </button>
      })}
      {!rows.length && <Empty art={query ? 'search' : 'gear'} size={82} title={query ? '没有匹配的装备' : '暂无可出售的装备'} />}
    </div>
    <footer className="sheet-footer"><button type="button" className="secondary-button" onClick={direct}>直接记收入</button></footer>
  </Sheet>
}

export function ContractChoices({ data, today, select, close, direct, categoryId, note, initial }: ChoiceProps & {
  categoryId?: string; note: string; initial?: Extract<EntryLink, { type: 'subscribe' }>
}) {
  const { compactMoney } = useDisplayMoney()
  const [creating, setCreating] = useState(!!initial)
  const [name, setName] = useState(initial?.name ?? note)
  const [period, setPeriod] = useState<Period>(initial?.period ?? 1)
  const tickets = upcomingTickets(data.subscriptions, data.renewals, today)
    .filter(row => !categoryId || row.subscription.categoryId === categoryId)
  const duplicate = data.subscriptions.find(row => row.status === 'active' && searchKey(row.name) === searchKey(name))
  return <Sheet title={creating ? '新增契约' : '选择契约'} compact close={close}
    onBack={() => { if (!creating || initial) return false; setCreating(false); return true }}>
    {creating ? <form className="sheet-form" onSubmit={event => {
      event.preventDefault()
      if (!name.trim()) return
      select({ type: 'subscribe', name: name.trim(), period })
    }}>
      <div className="sheet-scroll gear-fields">
        <label className="field">契约名称<input value={name} required maxLength={80} onChange={e => setName(e.target.value)} /></label>
        {duplicate && <div className="duplicate-contract-hint" role="status">
          <span>已有同名契约「{duplicate.name}」</span>
          <button type="button" className="secondary-button" onClick={() => select({ type: 'renew', subscription: duplicate })}>使用已有</button>
        </div>}
        <div className="field">扣费周期
          <PeriodPicker value={period} change={setPeriod}/>
        </div>
      </div>
      <footer className="sheet-footer">
        {!initial && <button type="button" className="secondary-button" onClick={() => setCreating(false)}>返回</button>}
        <button className="primary-button" type="submit" disabled={!name.trim()}>{duplicate ? '仍新增并带入' : '带入账单'}</button>
      </footer>
    </form> : <>
      <div className="sheet-scroll entry-choice">
        {tickets.map(({ subscription, due }) => {
          return <button key={subscription.id} type="button" className="record-row"
            onClick={() => select({ type: 'renew', subscription })}>
            <IconBadge appearance={subscription} />
            <span className="row-copy"><strong>{subscription.name}</strong>
              <small>{due ? '待扣 · ' : '提前扣款 · '}{subscription.nextRenewalDate}</small></span>
            <b>{compactMoney(subscription.amountMinor,subscription.currency)}</b><Icon name="caret-right" size={15} />
          </button>
        })}
        <button className="primary-button" type="button" onClick={() => setCreating(true)}><Icon name="plus" />新增契约</button>
      </div>
      <footer className="sheet-footer"><button className="secondary-button" type="button" onClick={direct}>直接记支出</button></footer>
    </>}
  </Sheet>
}
