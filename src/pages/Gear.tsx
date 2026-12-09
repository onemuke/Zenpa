import { useState } from 'react'
import type { ChangeEvent } from 'react'
import { inputAmount, money, parseAmount } from '../data/format'
import { gearIcons, gearKindLabels, gearMetrics, gearStatusLabels, gearTotals } from '../data/gear'
import { compressBillImage } from '../data/image'
import { gearKinds, gearStatuses } from '../data/model'
import type { Bill, GearItem, GearKind, GearStatus, Snapshot } from '../data/model'
import { DialogPresence } from '../ui/animation'
import { Confirm, Empty, Sheet, useAction } from '../ui/controls'
import { Icon, IconBadge, RecordIcon } from '../ui/icons'
import { Spark } from '../ui/p4'
import { useRepository } from '../ui/RepositoryProvider'

export function Gear({ data, today, back, notify }: {
  data: Snapshot; today: string; back: () => void; notify: (message: string) => void
}) {
  const [kind, setKind] = useState<GearKind | 'all'>('all')
  const [status, setStatus] = useState<GearStatus | 'all'>('all')
  const [editing, setEditing] = useState<GearItem | 'new'>()
  const totals = gearTotals(data.gear)
  const invested = money(totals.invested)
  const recovered = money(totals.recovered)
  const net = money(totals.net)
  const categoryItems = data.gear.filter(item => kind === 'all' || item.kind === kind)
  const { counts } = gearTotals(categoryItems)
  const items = categoryItems.filter(item => status === 'all' || item.status === status)
    .sort((a, b) => b.purchaseDate.localeCompare(a.purchaseDate) || b.createdAt.localeCompare(a.createdAt))

  return <div className="gear-page">
    <header className="gear-header">
      <button className="icon-button" type="button" aria-label="返回我的" onClick={back}><Icon name="arrow-left" size={22} /></button>
      <h1>装备库</h1>
      <button className="primary-button gear-add" type="button" onClick={() => setEditing('new')}>
        <Icon name="plus" size={19} />新增装备
      </button>
    </header>
    <dl className="gear-summary" aria-label="装备汇总">
      <div className="gear-summary-breakdown">
        <div><dt>总投入</dt><dd data-long={invested.length > 12}>{invested}</dd></div>
        <div><dt>已回血</dt><dd data-long={recovered.length > 12}>{recovered}</dd></div>
      </div>
      <div className="gear-summary-net">
        <div className="gear-net-label"><dt>净花费</dt><Spark className="gear-summary-spark" /></div>
        <dd data-long={net.length > 12}>{net}</dd>
      </div>
    </dl>
    <div className="gear-filters">
      <div className="segmented gear-kinds" role="group" aria-label="按分类筛选">
        {(['all', ...gearKinds] as const).map(value => <button type="button" key={value}
          aria-pressed={value === kind} onClick={() => setKind(value)}>
          {value === 'all' ? '全部' : gearKindLabels[value]}
        </button>)}
      </div>
      <div className="gear-status-filters" role="group" aria-label="按状态筛选">
        {(['all', ...gearStatuses] as const).map(value => <button type="button" key={value}
          aria-pressed={value === status} onClick={() => setStatus(value)}>
          {value === 'all' ? '全部' : gearStatusLabels[value]}<span>{value === 'all' ? categoryItems.length : counts[value]}</span>
        </button>)}
      </div>
    </div>
    {items.length ? <ul className="gear-list" aria-label="装备列表">
      {items.map(item => <li key={item.id}><GearCard item={item} today={today} edit={() => setEditing(item)} /></li>)}
    </ul> : <div className="gear-empty">
      <Empty icon={<RecordIcon name={gearIcons[kind === 'all' ? 'game' : kind]} size={28} />}
        title={data.gear.length ? '没有符合筛选的装备' : '装备库还是空的'} />
    </div>}
    <DialogPresence>{editing && <GearEditor key={editing === 'new' ? 'new' : editing.id}
      data={data} today={today} kind={kind === 'all' ? 'game' : kind} item={editing === 'new' ? undefined : editing}
      close={() => setEditing(undefined)} notify={notify} />}</DialogPresence>
  </div>
}

function GearCard({ item, today, edit }: { item: GearItem; today: string; edit: () => void }) {
  const { days, dailyFen } = gearMetrics(item, today)
  return <button type="button" className="gear-card" onClick={edit}>
    <span className="gear-card-photo">
      {item.imageData ? <img src={item.imageData} alt="" loading="lazy" />
        : <IconBadge appearance={item} fallback={gearIcons[item.kind]} size={35} />}
    </span>
    <span className="gear-card-title">
      <small>{gearKindLabels[item.kind]}</small>
      <strong>{item.name}</strong>
      <span className="gear-card-price">{money(item.priceFen)}</span>
    </span>
    <span className="gear-stamp" data-status={item.status}>{gearStatusLabels[item.status]}</span>
    <span className="gear-card-metrics">
      <span>持有 <b>{days} 天</b></span>
      <span>日均 <b>{money(dailyFen)}</b></span>
    </span>
  </button>
}

export function GearEditor({ data, item, bill, kind: initialKind, today, close, notify }: {
  data: Snapshot; item?: GearItem; bill?: Bill; kind: GearKind; today: string; close: () => void; notify: (message: string) => void
}) {
  const repository = useRepository()
  const [kind, setKind] = useState(item?.kind ?? initialKind)
  const [name, setName] = useState(item?.name ?? (bill?.note.trim() || (bill ? gearKindLabels[initialKind] : '')))
  const [price, setPrice] = useState(item ? inputAmount(item.priceFen) : bill ? inputAmount(bill.amountFen) : '')
  const [purchaseDate, setPurchaseDate] = useState(item?.purchaseDate ?? bill?.date ?? today)
  const [status, setStatus] = useState<GearStatus>(item?.status ?? 'using')
  const [salePrice, setSalePrice] = useState(item?.soldFen === undefined ? '' : inputAmount(item.soldFen))
  const [saleDate, setSaleDate] = useState(item?.soldDate ?? '')
  const [note, setNote] = useState(item?.note ?? '')
  const [imageData, setImageData] = useState(item?.imageData ?? bill?.imageData)
  const [syncPurchase, setSyncPurchase] = useState(false)
  const [syncSale, setSyncSale] = useState(false)
  const [confirm, setConfirm] = useState(false)
  const [dragging, setDragging] = useState(false)
  const task = useAction()
  const imageTask = useAction()
  const busy = task.busy || imageTask.busy
  const sold = status === 'sold'
  const saleAlreadyRecorded = data.bills.some(row => row.id === item?.soldBillId)
  const purchaseAlreadyRecorded = !!bill || data.bills.some(row => row.id === item?.billId)
  const soldDate = saleDate || (purchaseDate > today ? purchaseDate : today)

  function attachImage(file: File) {
    if (busy) return
    void imageTask.run(async () => setImageData(await compressBillImage(file)))
  }

  function pickImage(event: ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0]
    event.currentTarget.value = ''
    if (file) attachImage(file)
  }

  function save() {
    if (busy) return
    void task.run(async () => {
      const priceFen = parseAmount(price)
      if (priceFen === null || (syncPurchase && priceFen === 0)) {
        throw new Error(syncPurchase ? '同步支出时，购入价须大于 0' : '请输入有效的购入价')
      }
      const soldFen = sold && salePrice.trim() ? parseAmount(salePrice) : undefined
      if (soldFen === null || (sold && syncSale && !saleAlreadyRecorded && !soldFen)) {
        throw new Error(syncSale ? '同步收入时，回血金额须大于 0' : '请输入有效的回血金额')
      }
      await repository.saveGear({
        name, kind, priceFen, purchaseDate, status, soldFen, soldDate: sold ? soldDate : undefined,
        note, imageData, icon: item?.icon, color: item?.color,
      }, { existingId: item?.id, billId: bill?.id, syncPurchase, syncSale: sold && syncSale && !saleAlreadyRecorded })
      close()
      notify(bill ? '已收入装备库' : '装备已保存')
    })
  }

  return <>
    <Sheet title={item ? '编辑装备' : bill ? '收入装备库' : '新增装备'} close={close} busy={busy} compact>
      <form className="sheet-form gear-form" onSubmit={event => { event.preventDefault(); save() }}
        onPaste={event => {
          const file = Array.from(event.clipboardData.files).find(file => file.type.startsWith('image/'))
            ?? Array.from(event.clipboardData.items).find(row => row.kind === 'file' && row.type.startsWith('image/'))?.getAsFile()
          if (file) { event.preventDefault(); attachImage(file) }
        }}
        onDragOver={event => {
          if (!event.dataTransfer.types.includes('Files')) return
          event.preventDefault()
          setDragging(true)
        }}
        onDragLeave={event => {
          if (!(event.relatedTarget instanceof Node) || !event.currentTarget.contains(event.relatedTarget)) setDragging(false)
        }}
        onDrop={event => {
          setDragging(false)
          const files = Array.from(event.dataTransfer.files)
          if (!files.length) return
          event.preventDefault()
          attachImage(files.find(file => file.type.startsWith('image/')) ?? files[0])
        }}>
        <div className="sheet-scroll gear-fields">
          <label className="field">名称<input value={name} required maxLength={200} autoComplete="off"
            onChange={event => setName(event.currentTarget.value)} /></label>
          <div className="segmented gear-kinds" role="group" aria-label="装备分类">
            {gearKinds.map(value => <button type="button" key={value} aria-pressed={kind === value}
              onClick={() => setKind(value)}>{gearKindLabels[value]}</button>)}
          </div>
          <div className="gear-field-pair">
            <label className="field">购入价<input value={price} required inputMode="decimal" placeholder="¥ 0.00" maxLength={11}
              onChange={event => setPrice(event.currentTarget.value)} /></label>
            <label className="field">购入日期<input type="date" value={purchaseDate} required min="0001-01-01" max="9999-12-31"
              onChange={event => setPurchaseDate(event.currentTarget.value)} /></label>
          </div>
          {purchaseAlreadyRecorded ? <span className="gear-linked"><Icon name="check-circle" size={18} />已关联购入账单</span>
            : !item && <label className="gear-sync">
              <input type="checkbox" checked={syncPurchase} onChange={event => setSyncPurchase(event.currentTarget.checked)} />
              同步记一笔支出
            </label>}
          <div className="gear-form-status">
            <span>状态</span>
            <div className="segmented gear-kinds" role="group" aria-label="装备状态">
              {gearStatuses.map(value => <button type="button" key={value} aria-pressed={status === value}
                onClick={() => setStatus(value)}>{gearStatusLabels[value]}</button>)}
            </div>
          </div>
          {sold && <div className="gear-sale">
            <div className="gear-field-pair">
              <label className="field">回血金额<input value={salePrice} required={syncSale && !saleAlreadyRecorded}
                inputMode="decimal" placeholder="¥ 0.00" maxLength={11} onChange={event => setSalePrice(event.currentTarget.value)} /></label>
              <label className="field">卖出日期<input type="date" value={soldDate} required min={purchaseDate} max="9999-12-31"
                onChange={event => setSaleDate(event.currentTarget.value)} /></label>
            </div>
            {saleAlreadyRecorded ? <span className="gear-linked"><Icon name="check-circle" size={18} />已关联回血账单</span>
              : <label className="gear-sync">
                <input type="checkbox" checked={syncSale} onChange={event => setSyncSale(event.currentTarget.checked)} />
                同步记一笔回血收入
              </label>}
          </div>}
          <label className="field">备注<input value={note} maxLength={200} onChange={event => setNote(event.currentTarget.value)} /></label>
          <div className="gear-photo-field" data-dragging={dragging} role="group" aria-label="装备照片">
            {imageData && <img className="gear-photo-preview" src={imageData} alt="装备照片" />}
            <label className="secondary-button upload-field"><Icon name="upload" size={18} />{imageData ? '换图' : '选图'}
              <input type="file" aria-label={imageData ? '换图' : '选图'} accept="image/*" disabled={busy} onChange={pickImage} />
            </label>
            <label className="secondary-button upload-field"><RecordIcon name="camera" size={18} />拍照
              <input type="file" aria-label="拍照" accept="image/*" capture="environment" disabled={busy} onChange={pickImage} />
            </label>
            {imageData && <button type="button" className="icon-button danger-text" aria-label="删除照片" disabled={busy}
              onClick={() => { setImageData(undefined); imageTask.clearError() }}><Icon name="delete" size={19} /></button>}
          </div>
          {imageTask.busy && <p role="status" className="gear-image-progress">正在处理图片…</p>}
        </div>
        {(task.error || imageTask.error) && <p className="form-error gear-form-error" role="alert">{task.error || imageTask.error}</p>}
        <footer className="sheet-footer">
          {item && <button type="button" className="icon-button danger-text" aria-label="删除装备" disabled={busy}
            onClick={() => setConfirm(true)}><Icon name="delete" size={20} /></button>}
          <button className="primary-button" type="submit" disabled={busy}>{task.busy ? '保存中…' : '保存装备'}</button>
        </footer>
      </form>
    </Sheet>
    <DialogPresence>{item && confirm && <Confirm key="gear-delete" title="删除装备？"
      description={<strong>{item.name}</strong>} actionLabel="删除装备" close={() => setConfirm(false)}
      action={async () => { await repository.deleteGear(item.id); close(); notify('装备已删除') }} />}</DialogPresence>
  </>
}
