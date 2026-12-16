import { useDisplayMoney } from '../native/preferences'
import { DateField } from '../ui/DatePicker'
import { useCoverEditor } from '../ui/CoverEditor'
import { useMemo, useState, type ChangeEvent } from 'react'
import { inputAmount, money, parseAmount } from '../data/format'
import { gearKindForCategory, gearMetrics, vehicleCosts } from '../data/gear'
import { searchKey } from '../data/global-search'
import { resolveIcon } from '../data/icon-catalog'
import { StoredImage, useImagePicker } from '../ui/StoredImage'
import { MAIN_BOOK_ID, type Bill, type GearInput, type GearItem, type Snapshot } from '../data/model'
import { DialogPresence } from '../ui/animation'
import { Confirm, Empty, Select, Sheet, useAction } from '../ui/controls'
import { AppearancePicker, CategoryBadge, Icon, IconBadge, RecordIcon } from '../ui/icons'
import { useRepository } from '../ui/RepositoryProvider'

export function GearEditor({ data, item, bill, kind: initialKind, today, close, notify, parent, replace, action, saved, draft }: {
  draft?: { pickBlob: (file: File) => Promise<string>; gear: Partial<GearInput>; select: (gear: GearInput) => void }
  data: Snapshot; item?: GearItem; bill?: Bill; kind: string; today: string; close: () => void; notify: (message: string) => void
  parent?: GearItem; replace?: GearItem; action?: 'sold' | 'retired'; saved?: (item: GearItem) => void
}) {
  const repository = useRepository()
  const categories = data.settings.gearCategories
  const seed = item ?? draft?.gear
  const [group, setGroup] = useState(seed?.parentId ?? '')
  const groups = !item ? data.gear.filter(row => !row.parentId && row.status === 'using' && row.kind === 'computer') : []
  const [kind, setKind] = useState(parent ? 'hardware' : seed?.kind ?? categories.find(row => row.id === initialKind)?.id ?? categories[0].id)
  const [name, setName] = useState(seed?.name ?? bill?.note.trim() ?? '')
  const [platform, setPlatform] = useState(seed?.platform ?? '')
  const [disposition, setDisposition] = useState<'detach' | 'retired' | 'sold'>('detach')
  const status = action ?? item?.status ?? 'using'
  const [pickingIcon, setPickingIcon] = useState(false)
  const [pickingBill, setPickingBill] = useState(false)
  const [billQuery, setBillQuery] = useState('')
  const [pickedBill, setPickedBill] = useState<Bill | undefined>(bill)
  const [icon, setIcon] = useState(seed?.icon)
  const [color, setColor] = useState(seed?.color)
  const appearance = icon ? { icon, color } : categories.find(row => row.id === kind)
  const parts = item ? data.gear.filter(row => row.parentId === item.id) : []
  const [partsOnly, setPartsOnly] = useState(parts.length > 0 && item?.priceFen === 0)
  const bundle = item && gearMetrics(item, today, parts, item.kind === 'vehicle' ? vehicleCosts(data, today).get(item.id)?.total : 0)
  const bundled = bundle?.count ?? 0
  const duplicate = !item && data.gear.find(row => row.status === 'using' && searchKey(row.name) === searchKey(name)
    && (!row.parentId || data.gear.some(root => root.id === row.parentId && root.status === 'using')))
  const { money: displayMoney } = useDisplayMoney()
  const [price, setPrice] = useState(seed?.priceFen !== undefined ? inputAmount(seed.priceFen) : bill ? inputAmount(bill.amountFen) : '')
  const [purchaseDate, setPurchaseDate] = useState(seed?.purchaseDate ?? bill?.date ?? today)
  const [salePrice, setSalePrice] = useState(item?.soldFen === undefined ? '' : inputAmount(item.soldFen))
  const [endDate, setEndDate] = useState(item?.endDate ?? today)
  const [note, setNote] = useState(seed?.note ?? '')
  const { imageId, coverCrop, adjust, replaceImage, editor: coverEditor } = useCoverEditor({
    imageId: seed?.imageId ?? bill?.imageId, coverCrop: seed?.imageId ? seed.coverCrop : undefined
  }, 'gear')
  const [syncPurchase, setSyncPurchase] = useState(false)
  const [syncSale, setSyncSale] = useState(false)
  const [confirm, setConfirm] = useState(false)
  const [dragging, setDragging] = useState(false)
  const task = useAction()
  const imageTask = useAction()
  const busy = task.busy || imageTask.busy
  const sold = status === 'sold' || disposition === 'sold'
  const saleAlreadyRecorded = data.bills.some(row => row.id === item?.soldBillId)
  const purchaseAlreadyRecorded = !!pickedBill || data.bills.some(row => item?.purchaseBillIds?.includes(row.id))
  const canPickFromBills = !item && !bill && !draft && !action && !replace
  const candidateBills = useMemo(() => {
    if (!pickingBill) return []
    const collectedIds = new Set(data.gear.flatMap(row => row.purchaseBillIds ?? []))
    const byCat = new Map(data.categories.map(row => [row.id, row]))
    const term = searchKey(billQuery)
    return data.bills
      .filter(row => {
        if (row.type !== 'expense' || row.subscriptionId || collectedIds.has(row.id)) return false
        const cat = byCat.get(row.categoryId)
        const target = gearKindForCategory(cat, MAIN_BOOK_ID)
        if (!target || (target === 'vehicle' && !cat?.items?.some(i => i.id === row.itemId && (i.id === 'vehicle-purchase' || i.name === '购车')))) return false
        if (!term) return true
        return searchKey([row.note, cat?.name ?? '', inputAmount(row.amountFen)].join(' ')).includes(term)
      })
      .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt))
      .slice(0, 60)
  }, [pickingBill, data.bills, data.gear, data.categories, billQuery])
  const saleAmount = parseAmount(salePrice)
  const saleNet = action === 'sold' && bundle && saleAmount !== null ? bundle.net - saleAmount : undefined
  const title = action === 'sold' ? '出售装备' : action === 'retired' ? '淘汰装备' : item ? '编辑装备'
    : replace ? '更换配件' : parent ? '新增配件' : bill || draft ? '收入装备库' : '新增装备'

  const pickBlob = useImagePicker()

  function attachImage(file: File) {
    if (busy) return
    void imageTask.run(async () => adjust(await (draft?.pickBlob ?? pickBlob)(file)))
  }

  function pickImage(event: ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0]
    event.currentTarget.value = ''
    if (file) attachImage(file)
  }

  function save() {
    if (busy) return
    void task.run(async () => {
      const priceFen = partsOnly ? 0 : parseAmount(price)
      if (priceFen === null || (syncPurchase && priceFen === 0)) {
        throw new Error(syncPurchase ? '同步支出时，购入价须大于 0' : '请输入有效的购入价')
      }
      const amount = sold ? saleAmount : undefined
      if (amount === null || (sold && syncSale && !amount)) {
        throw new Error(syncSale ? '同步收入时，卖出价须大于 0' : '请输入有效的卖出价')
      }
      const gear: GearInput = {
        name, kind, priceFen, purchaseDate, status, note, imageId, coverCrop, icon, color, parentId: kind === 'hardware' ? parent?.id ?? (group || undefined) : undefined,
        soldFen: status === 'sold' ? amount : undefined, endDate: status === 'using' ? undefined : endDate,
        platform: kind === 'game' ? platform : undefined,
      }
      if (draft) {
        if (!name.trim() || priceFen <= 0) throw new Error('请填写名称和购入价')
        draft.select(gear)
        close()
        return
      }
      const result = await repository.saveGear(gear, {
        existingId: item?.id, billId: pickedBill?.id, syncPurchase: syncPurchase && !pickedBill, syncSale: sold && syncSale && !saleAlreadyRecorded,
        replace: replace && { id: replace.id, action: disposition, soldFen: amount },
      })
      saved?.(result)
      close()
      notify(pickedBill ? '已收入装备库' : action === 'sold' ? '装备已出售' : action === 'retired' ? '装备已淘汰' : '装备已保存')
    })
  }

  return <>
    <Sheet title={title} close={close} busy={busy} compact>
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
          {action ? <div className="gear-action-title">
            <strong>{name}</strong>
            {!!bundled && <p>{bundled} 件配件将随整机一起{action === 'sold' ? '出售' : '淘汰'}</p>}
          </div> : <>
            {parent && <strong>{parent.name}</strong>}
            {canPickFromBills && <button type="button" className="secondary-button gear-pick-bill" onClick={() => setPickingBill(true)}>
              <Icon name="receipt" size={17} />
              <span>{pickedBill ? `已选账单 · ${pickedBill.date}` : '从历史账单选取入库'}</span>
            </button>}
            <label className="field">{replace ? '新配件名称' : '名称'}<input value={name} required maxLength={200} autoComplete="off"
              onChange={event => setName(event.currentTarget.value)} /></label>
            {duplicate && <small role="status">已持有「{duplicate.name}」{duplicate.platform && ' · ' + duplicate.platform}</small>}
            <label className="field">分类<Select aria-label="装备分类" disabled={!!parent || !!item?.parentId} value={kind} onChange={event => {
              setKind(event.target.value)
              if (event.target.value !== 'computer') setPartsOnly(false)
            }}>
              {categories.map(row => <option key={row.id} value={row.id} disabled={row.id !== 'computer' && !!parts.length}>{row.name}</option>)}
            </Select></label>
            {kind === 'game' && <>
              <label className="field">平台<input value={platform} maxLength={30} list="gear-platforms"
                onChange={e => setPlatform(e.target.value)} /></label>
              <datalist id="gear-platforms">{['Switch', 'Switch 2', 'PS5', 'PS4', 'Xbox'].map(value =>
                <option key={value} value={value} />)}</datalist>
            </>}
            <div className="gear-field-pair">
              <label className="field">{parts.length ? '基础价' : kind === 'vehicle' ? '成交总价' : '购入价'}
                <input value={partsOnly ? '0' : price} required disabled={partsOnly} inputMode="decimal" placeholder="¥ 0.00" maxLength={11}
                  onChange={event => setPrice(event.currentTarget.value)} /></label>
              <label className="field">{replace ? '更换日期' : partsOnly ? '组装日期' : '购入日期'}<DateField title={replace ? '更换日期' : partsOnly ? '组装日期' : '购入日期'} value={purchaseDate} max={today} onChange={setPurchaseDate} /></label>
            </div>
            {!!groups.length && kind === 'hardware' && !parent && <label className="field">所属装备
              <Select aria-label="所属装备" value={group} onChange={event => setGroup(event.target.value)}>
                <option value="">独立装备</option>
                {groups.map(row => <option key={row.id} value={row.id}>{row.name}</option>)}
              </Select>
            </label>}
            {!draft && !parent && !pickedBill && kind === 'computer' && (!item || !!parts.length) && <label className="gear-sync">
              <input type="checkbox" checked={partsOnly} onChange={event => {
                setPartsOnly(event.target.checked)
                if (event.target.checked) setSyncPurchase(false)
              }} />价格由配件累加
            </label>}
            {item && bundle && !!parts.length && <strong>
              配置合计 {money(bundle.current - item.priceFen + (partsOnly ? 0 : parseAmount(price) ?? 0))}
            </strong>}
            {purchaseAlreadyRecorded ? <span className="gear-linked"><Icon name="check-circle" size={18} />已关联购入账单</span>
              : !draft && !item && !partsOnly && <label className="gear-sync">
                <input type="checkbox" checked={syncPurchase} onChange={event => setSyncPurchase(event.target.checked)} />
                同步记一笔支出
              </label>}
          </>}
          {replace && <label className="field">原配件 · {replace.name}
            <Select aria-label="原配件处理" value={disposition} onChange={e => setDisposition(e.target.value as typeof disposition)}>
              <option value="detach">移回收藏柜</option>
              <option value="sold">同时出售</option>
              <option value="retired">同时淘汰</option>
            </Select>
          </label>}
          {(sold || status === 'retired') && <div className="gear-sale">
            {sold && <label className="field">{replace ? '原配件卖出价' : '卖出价'}<input value={salePrice} required
              inputMode="decimal" placeholder="¥ 0.00" maxLength={11} onChange={event => setSalePrice(event.target.value)} /></label>}
            {!replace && <label className="field">{sold ? '卖出日期' : '淘汰日期'}
              <DateField title={sold ? '卖出日期' : '淘汰日期'} value={endDate} min={purchaseDate} max={today} onChange={setEndDate} /></label>}
            {saleNet !== undefined && <strong>{saleNet < 0 ? '赚了 ' : '净花费 '}{money(Math.abs(saleNet))}</strong>}
            {sold && (saleAlreadyRecorded ? <span className="gear-linked"><Icon name="check-circle" size={18} />已关联回血账单</span>
              : <label className="gear-sync">
                <input type="checkbox" checked={syncSale} onChange={event => setSyncSale(event.target.checked)} />
                同步记一笔收入
              </label>)}
          </div>}
          {!action && <>
            <label className="field">备注<input value={note} maxLength={200} onChange={event => setNote(event.currentTarget.value)} /></label>
            <div className="gear-photo-field" data-dragging={dragging} role="group" aria-label="装备照片">
              {imageId ? <button type="button" className="gear-photo-preview" aria-label="调整封面" onClick={() => adjust(imageId)}>
                <StoredImage imageId={imageId} alt="装备照片" /><Icon name="edit" size={14} />
              </button>
                : <button type="button" aria-label="更换装备图标" className="gear-icon" onClick={() => setPickingIcon(true)}>
                  <IconBadge appearance={appearance} size={30} /><Icon name="edit" size={14} />
                </button>}
              <label className="secondary-button upload-field"><Icon name="upload" size={18} />{imageId ? '换图' : '选图'}
                <input type="file" aria-label={imageId ? '换图' : '选图'} accept="image/*" disabled={busy} onChange={pickImage} />
              </label>
              <label className="secondary-button upload-field"><RecordIcon name="camera" size={18} />拍照
                <input type="file" aria-label="拍照" accept="image/*" capture="environment" disabled={busy} onChange={pickImage} />
              </label>
              {imageId && <button type="button" className="icon-button danger-text" aria-label="删除照片" disabled={busy}
                onClick={() => { replaceImage(undefined); imageTask.clearError() }}><Icon name="delete" size={19} /></button>}
            </div>
            {imageTask.busy && <p role="status" className="gear-image-progress">正在处理图片…</p>}
          </>}
        </div>
        {(task.error || imageTask.error) && <p className="form-error gear-form-error" role="alert">{task.error || imageTask.error}</p>}
        <footer className="sheet-footer">
          {item && !action && <button type="button" className="icon-button danger-text" aria-label="删除装备" disabled={busy}
            onClick={() => setConfirm(true)}><Icon name="delete" size={20} /></button>}
          <button className="primary-button" type="submit" disabled={busy}>{task.busy ? '保存中…' : action === 'sold' ? '确认出售' : action === 'retired' ? '确认淘汰' : replace ? '确认更换' : draft ? '带入账单' : '保存装备'}</button>
        </footer>
      </form>
    </Sheet>
    {coverEditor}
    <DialogPresence>{pickingBill && <Sheet key="pick-bill" title="从历史账单选取" close={() => setPickingBill(false)}>
      <div className="sheet-scroll gear-fields">
        <label className="search-field"><Icon name="search" size={18} />
          <input type="search" placeholder="搜索设备名、游戏名或金额" value={billQuery} autoFocus
            onChange={event => setBillQuery(event.currentTarget.value)} />
        </label>
        {candidateBills.length ? candidateBills.map(row => {
          const cat = data.categories.find(c => c.id === row.categoryId)
          return <button type="button" className="record-row" key={row.id} onClick={() => {
            setPickedBill(row)
            setName(row.note.trim() || cat?.name || '')
            setPrice(inputAmount(row.amountFen).replace(/\.00$/, ''))
            setPurchaseDate(row.date)
            if (row.imageId) replaceImage(row.imageId)
            const matchedKind = gearKindForCategory(cat, MAIN_BOOK_ID)
            const target = cat?.items?.find(item => item.id === row.itemId)?.name
            const kind = matchedKind === 'device' && target === '电脑配件' ? 'hardware' : matchedKind
            if (!parent && kind && categories.some(c => c.id === kind)) setKind(kind)
            setSyncPurchase(false)
            setPartsOnly(false)
            setPickingBill(false)
          }}>
            <CategoryBadge category={cat} type="expense" />
            <span className="row-copy"><strong>{row.note || cat?.name}</strong><small>{row.date} · {cat?.name}</small></span>
            <strong className="row-money">{displayMoney(row.amountFen).replace(/\.00$/, '')}</strong>
          </button>
        }) : <Empty icon={<Icon name="receipt" />} title={billQuery ? '没有匹配的装备支出' : '没有可入库的支出'} />}
      </div>
    </Sheet>}</DialogPresence>
    <DialogPresence>{pickingIcon && <Sheet key="icon" title="装备图标" close={() => setPickingIcon(false)}>
      <div className="sheet-scroll gear-fields">
        <AppearancePicker value={resolveIcon(appearance).id} color={appearance?.color}
          onIcon={setIcon} onColor={tone => { setIcon(resolveIcon(appearance).id); setColor(tone) }} />
      </div>
      <footer className="sheet-footer">
        <button className="secondary-button" type="button" onClick={() => {
          setIcon(undefined); setColor(undefined); setPickingIcon(false)
        }}>跟随分类</button>
        <button className="primary-button" type="button" onClick={() => setPickingIcon(false)}>完成</button>
      </footer>
    </Sheet>}</DialogPresence>
    <DialogPresence>{item && confirm && <Confirm key="gear-delete" title="删除装备？"
      description={<><strong>{item.name}</strong>{!!parts.length && <p>配件将移回收藏柜和历史装备。</p>}</>} actionLabel="删除装备" close={() => setConfirm(false)}
      action={async () => { await repository.deleteGear(item.id); close(); notify('装备已删除') }} />}</DialogPresence>
  </>
}
