import { triggerFeedback } from '../native/feedback'
import { useDisplayMoney } from '../native/preferences'
import { DateField } from '../ui/DatePicker'
import { coverStyle, useCoverEditor } from '../ui/CoverEditor'
import { useEffect, useMemo, useState, type ChangeEvent } from 'react'
import { inputAmount, parseAmount } from '../data/format'
import { gearBillCategory, gearBillIcon, gearKindForCategory, gearMetrics, vehicleCategory, vehicleCosts } from '../data/gear'
import { searchKey } from '../data/global-search'
import { resolveIcon } from '../data/icon-catalog'
import { StoredImage, useImagePicker } from '../ui/StoredImage'
import type { Bill, BookData, GearInput, GearItem } from '../data/model'
import { SwitchTabs } from '../ui/p4'
import { DialogPresence } from '../ui/animation'
import { Empty, Select, Sheet, useAction } from '../ui/controls'
import { IconPicker, Icon, IconBadge, RecordIcon, IconColorPicker } from '../ui/icons'
import { useRepository } from '../ui/RepositoryProvider'
import { useBillsByCategory, useBillsByIds } from '../ui/use-bills'

export function GearEditor({ data, item, bill, kind: initialKind, today, close, notify, parent, replace, action, saved, draft, editBill }: {
  editBill?: (bill: Bill) => void
  draft?: { pickBlob: (file: File) => Promise<string>; gear: Partial<GearInput>; select: (gear: GearInput) => void }
  data: BookData; item?: GearItem; bill?: Bill; kind: string; today: string; close: () => void; notify: (message: string) => void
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
  const [photoMenu, setPhotoMenu] = useState(false)
  const [pickingIcon, setPickingIcon] = useState(false)
  const [pickingBill, setPickingBill] = useState<'purchase' | 'sale'>()
  const [pickedSale, setPickedSale] = useState<Bill>()
  const [pickedBill, setPickedBill] = useState<Bill | undefined>(bill)
  const [icon, setIcon] = useState(seed?.icon ?? (bill ? gearBillIcon(data.categories.find(c => c.id === bill.categoryId), bill.itemId) : undefined))
  const [color, setColor] = useState(seed?.color)
  const appearance = icon ? { icon, color } : categories.find(row => row.id === kind)
  const parts = item ? data.gear.filter(row => row.parentId === item.id) : []
  const [partsOnly, setPartsOnly] = useState(item?.kind === 'computer' && item.priceFen === 0 && !item.purchaseBillIds?.length)
  const bundle = item && parts.length ? gearMetrics(item, today, parts) : undefined
  const bundled = bundle?.count ?? 0
  const duplicate = !item && data.gear.find(row => row.status === 'using' && searchKey(row.name) === searchKey(name)
    && (!row.parentId || data.gear.some(root => root.id === row.parentId && root.status === 'using')))
  const { money, compactMoney } = useDisplayMoney()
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
  const [saleCategoryId, setSaleCategoryId] = useState('')
  const [purchaseCategoryId, setPurchaseCategoryId] = useState('')
  const saleCategory = gearBillCategory(data.categories, kind, 'income')
  const purchaseCategory = gearBillCategory(data.categories, kind, 'expense')
  const [dragging, setDragging] = useState(false)
  const task = useAction()
  const imageTask = useAction()
  const busy = task.busy || imageTask.busy
  const sold = status === 'sold' || disposition === 'sold'
  const linkedIds = useMemo(
    () => [...(item?.purchaseBillIds ?? []), ...(item?.soldBillId ? [item.soldBillId] : [])],
    [item?.purchaseBillIds, item?.soldBillId],
  )
  const linkedBills = useBillsByIds(linkedIds, linkedIds.length > 0)
  const saleBill = item?.soldBillId ? linkedBills.get(item.soldBillId) : undefined
  const purchaseBill = pickedBill ?? item?.purchaseBillIds?.map(id => linkedBills.get(id)).find((row): row is Bill => !!row)
  const canPickFromBills = !item && !bill && !draft && !action && !replace
  const fixedPurchase = kind === 'vehicle' ? undefined : purchaseBill
  const saleAmount = saleBill?.amountFen ?? parseAmount(salePrice)
  const carCategory = useMemo(() => vehicleCategory(data.categories), [data.categories])
  const carBills = useBillsByCategory(carCategory?.id, '', endDate, action === 'sold' && item?.kind === 'vehicle' && !!carCategory)
  const preview = action === 'sold' && item && saleAmount !== null
    ? gearMetrics({ ...item, endDate, soldFen: saleAmount }, today, parts,
      item.kind === 'vehicle' ? vehicleCosts(data, endDate, carBills).get(item.id)?.total : 0) : undefined
  const title = action === 'sold' ? '出售装备' : action === 'retired' ? '淘汰装备' : item ? '编辑装备'
    : replace ? '更换配件' : parent ? '新增配件' : bill || draft ? '加入装备库' : '新增装备'

  const pickBlob = useImagePicker()

  function syncCategory(type: 'income' | 'expense') {
    const income = type === 'income'
    const setValue = income ? setSaleCategoryId : setPurchaseCategoryId
    return <label className="field">{income ? '收入分类' : '支出分类'}
      <Select required value={income ? saleCategoryId : purchaseCategoryId} onChange={event => setValue(event.target.value)}>
        <option value="">请选择分类</option>
        {data.categories.filter(row => !row.disabled && row.type === type).map(row => <option key={row.id} value={row.id}>{row.name}</option>)}
      </Select>
    </label>
  }

  function linkedRecord(row: Bill) {
    const label = row.type === 'income' ? '出售账单' : '购入账单'
    const content = <>{label} · {row.date} · {compactMoney(row.amountFen)}</>
    return editBill && item ? <button type="button" className="secondary-button gear-linked" onClick={() => editBill(row)}>
      {content}<Icon name="caret-right" size={16} /></button>
      : <span className="gear-linked"><Icon name="check-circle" size={18} />{content}</span>
  }

  function attachImage(file: File) {
    if (busy) return
    void imageTask.run(async () => adjust(await (draft?.pickBlob ?? pickBlob)(file)))
  }

  function applyIcon(next?: string) {
    setIcon(next)
    setColor(undefined)
    replaceImage(undefined)
    imageTask.clearError()
    setPickingIcon(false)
  }

  function pickImage(event: ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0]
    event.currentTarget.value = ''
    if (file) { setPhotoMenu(false); attachImage(file) }
  }

  function save() {
    if (busy) return
    void task.run(async () => {
      const priceFen = fixedPurchase?.amountFen ?? (partsOnly ? 0 : parseAmount(price))
      if (priceFen === null || (syncPurchase && priceFen === 0)) {
        throw new Error(syncPurchase ? '同步支出时，购入价须大于 0' : '请输入有效的购入价')
      }
      const amount = sold ? saleAmount : undefined
      if (amount === null || (sold && syncSale && !amount)) {
        throw new Error(syncSale ? '同步收入时，出售价须大于 0' : '请输入有效的出售价')
      }
      if (!purchaseBill && !draft && !item && !partsOnly && syncPurchase && !(purchaseCategory?.id ?? purchaseCategoryId)) {
        throw new Error('请选择支出分类')
      }
      if (sold && !saleBill && !pickedSale && syncSale && !(saleCategory?.id ?? saleCategoryId)) {
        throw new Error('请选择收入分类')
      }
      const gear: GearInput = {
        name, kind, priceFen, purchaseDate: fixedPurchase?.date ?? purchaseDate, status, note, imageId, coverCrop, icon, color,
        parentId: kind === 'hardware' ? parent?.id ?? (group || undefined) : undefined,
        soldFen: status === 'sold' ? amount : undefined, endDate: status === 'using' ? undefined : saleBill?.date ?? endDate,
        platform: kind === 'game' ? platform : undefined,
      }
      if (draft) {
        if (!name.trim() || priceFen <= 0) throw new Error('请填写名称和购入价')
        draft.select(gear)
        close()
        return
      }
      const result = await repository.saveGear(gear, {
        saleCategoryId: saleCategory?.id ?? saleCategoryId,
        purchaseCategoryId: purchaseCategory?.id ?? purchaseCategoryId,
        existingId: item?.id, billId: pickedSale?.id ?? pickedBill?.id, syncPurchase: syncPurchase && !pickedBill, syncSale: sold && syncSale && !saleBill,
        replace: replace && { id: replace.id, action: disposition, soldFen: amount },
      })
      saved?.(result)
      close()
      notify(pickedBill ? '已加入装备库' : action === 'sold' ? '装备已出售' : action === 'retired' ? '装备已淘汰' : '装备已保存')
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
        <div className="sheet-scroll gear-fields" data-computer-entry={canPickFromBills && kind === 'computer' && !purchaseBill || undefined}>
          {action ? <div className="gear-action-title">
            <strong>{name}</strong>
            {!!bundled && <p>{bundled} 件配件将随整机一起{action === 'sold' ? '出售' : '淘汰'}</p>}
          </div> : <>
            {parent && <strong>{parent.name}</strong>}
            {canPickFromBills && <div className="gear-bill-pick">
              <button type="button" className="secondary-button gear-pick-bill" onClick={() => setPickingBill('purchase')}>
                <Icon name="receipt" size={17} />
                <span>{pickedBill ? `${pickedBill.date} · ${compactMoney(pickedBill.amountFen)}` : '从账单入库'}</span>
              </button>
              {pickedBill && <button type="button" className="icon-button" aria-label="解除所选账单" onClick={() => {
                if (imageId === pickedBill.imageId) replaceImage(undefined)
                const cat = data.categories.find(c => c.id === pickedBill.categoryId)
                if (icon === gearBillIcon(cat, pickedBill.itemId)) setIcon(undefined)
                setPickedBill(undefined)
              }}><Icon name="close" /></button>}
            </div>}
            <div className="gear-identity">
              <button type="button" aria-label="装备封面" className="gear-cover" data-dragging={dragging} disabled={busy} onClick={() => setPhotoMenu(true)}>
                {imageId ? <StoredImage className="binder-cover" style={coverStyle(coverCrop)} imageId={imageId} alt="装备照片" />
                  : <RecordIcon name={resolveIcon(appearance).id} size={60} />}
                <Icon name="camera" size={22} />
              </button>
              <input aria-label={replace ? '新配件名称' : '名称'} placeholder={replace ? '新配件名称' : '装备名称'}
                value={name} required maxLength={200} autoComplete="off" onChange={event => setName(event.target.value)} />
              <Select aria-label="装备分类" disabled={!!parent || !!item?.parentId || !!parts.length} value={kind} onChange={event => {
                setKind(event.target.value)
                setPartsOnly(false)
              }}>
                {categories.map(row => <option key={row.id} value={row.id}>{row.name}</option>)}
              </Select>
            </div>
            {imageTask.busy && <p role="status" className="gear-image-progress">正在处理图片…</p>}
            {duplicate && <small role="status">已持有「{duplicate.name}」{duplicate.platform && ' · ' + duplicate.platform}</small>}
            {kind === 'game' && <div className="gear-platform-field">
              <label className="field">平台<input value={platform} maxLength={30} placeholder="输入或选择平台"
                onChange={e => setPlatform(e.target.value)} /></label>
              <div className="gear-platform-chips" role="group" aria-label="常用平台">
                {['Switch', 'Switch 2', 'PS5', 'PS4', 'Xbox'].map(value => (
                  <button key={value} type="button" aria-pressed={platform.trim() === value}
                    onClick={() => { triggerFeedback('select'); setPlatform(value) }}>{value}</button>
                ))}
              </div>
            </div>}
            {!draft && !purchaseBill && kind === 'computer' && <SwitchTabs label="电脑录入方式"
              options={{ whole: '整机购入', parts: '配件组装' }} value={partsOnly ? 'parts' : 'whole'}
              onChange={mode => { setPartsOnly(mode === 'parts'); if (mode === 'parts') setSyncPurchase(false) }} />}
            {fixedPurchase ? !canPickFromBills && linkedRecord(fixedPurchase) : <div className={partsOnly ? undefined : 'gear-field-pair'}>
              {!partsOnly && <label className="field">{parts.length ? '基础价' : kind === 'vehicle' ? '购车总价' : '购入价'}
                <input value={price} required inputMode="decimal" placeholder="¥ 0.00" maxLength={11}
                  onChange={event => setPrice(event.currentTarget.value)} /></label>}
              <label className="field">{replace ? '更换日期' : partsOnly ? '组装日期' : '购入日期'}<DateField title={replace ? '更换日期' : partsOnly ? '组装日期' : '购入日期'} value={purchaseDate} max={today} onChange={setPurchaseDate} /></label>
            </div>}
            {!!groups.length && kind === 'hardware' && !parent && <label className="field">所属电脑
              <Select aria-label="所属电脑" value={group} onChange={event => setGroup(event.target.value)}>
                <option value="">独立装备</option>
                {groups.map(row => <option key={row.id} value={row.id}>{row.name}</option>)}
              </Select>
            </label>}
            {item && bundle && !!parts.length && <strong>
              配置合计 {money(bundle.current - item.priceFen + (fixedPurchase?.amountFen ?? (partsOnly ? 0 : parseAmount(price) ?? 0)))}
            </strong>}
            {purchaseBill ? !fixedPurchase && <span className="gear-linked"><Icon name="check-circle" size={18} />已关联购入账单</span>
              : !draft && !item && !partsOnly && <label className="gear-sync">
                <input type="checkbox" checked={syncPurchase} onChange={event => setSyncPurchase(event.target.checked)} />
                同步记一笔支出{purchaseCategory && ' · ' + purchaseCategory.name}
              </label>}
            {!purchaseBill && !draft && !item && !partsOnly && syncPurchase && !purchaseCategory && syncCategory('expense')}
          </>}
          {replace && <label className="field">原配件 · {replace.name}
            <Select aria-label="原配件处理" value={disposition} onChange={e => setDisposition(e.target.value as typeof disposition)}>
              <option value="detach">移回收藏柜</option>
              <option value="sold">同时出售</option>
              <option value="retired">同时淘汰</option>
            </Select>
          </label>}
          {(sold || status === 'retired') && <div className="gear-sale">
            {item && sold && !saleBill && <div className="gear-bill-pick">
              <button type="button" className="secondary-button gear-pick-bill" onClick={() => setPickingBill('sale')}>
                <Icon name="receipt" size={17} />{pickedSale ? pickedSale.date + ' · ' + compactMoney(pickedSale.amountFen) : '选择已有收入'}
              </button>
              {pickedSale && <button type="button" className="icon-button" aria-label="解除所选收入" onClick={() => setPickedSale(undefined)}>
                <Icon name="close" /></button>}
            </div>}
            {saleBill ? linkedRecord(saleBill) : !pickedSale && <>
              {sold && <label className="field">{replace ? '原配件出售价' : '出售价'}<input value={salePrice} required
                inputMode="decimal" placeholder="¥ 0.00" maxLength={11} onChange={event => setSalePrice(event.target.value)} /></label>}
              {!replace && <label className="field">{sold ? '出售日期' : '淘汰日期'}
                <DateField title={sold ? '出售日期' : '淘汰日期'} value={endDate} min={fixedPurchase?.date ?? purchaseDate} max={today} onChange={setEndDate} /></label>}
              {sold && <label className="gear-sync">
                <input type="checkbox" checked={syncSale} onChange={event => setSyncSale(event.target.checked)} />
                同步记一笔收入{saleCategory && ' · ' + saleCategory.name}
              </label>}
              {sold && syncSale && !saleCategory && syncCategory('income')}
            </>}
            {preview && <strong>{preview.net < 0 ? '净赚 ' : '净花费 '}{compactMoney(Math.abs(preview.net))}
              {' · '}{preview.days} 天{kind !== 'vehicle' && preview.net >= 0 && ' · 日均 ' + money(preview.dailyFen)}</strong>}
          </div>}
          {!action && <label className="field">备注<input value={note} maxLength={200} onChange={event => setNote(event.target.value)} /></label>}
        </div>
        {(task.error || imageTask.error) && <p className="form-error gear-form-error" role="alert">{task.error || imageTask.error}</p>}
        <footer className="sheet-footer">
          <button className="primary-button" type="submit" disabled={busy}>{task.busy ? '保存中…' : action === 'sold' ? '确认出售' : action === 'retired' ? '确认淘汰' : replace ? '确认更换' : draft ? '带入账单' : '保存装备'}</button>
        </footer>
      </form>
    </Sheet>
    {coverEditor}
    <DialogPresence>{pickingBill && <GearBillPicker key="pick-bill" data={data} today={today} sale={pickingBill === 'sale'}
      close={() => setPickingBill(undefined)} pick={row => {
        if (pickingBill === 'sale') {
          setPickedSale(row)
          setSalePrice(inputAmount(row.amountFen))
          setEndDate(row.date)
          setSyncSale(false)
          setPickingBill(undefined)
          return
        }
        const cat = data.categories.find(c => c.id === row.categoryId)
        setPickedBill(row)
        setIcon(gearBillIcon(cat, row.itemId))
        setColor(undefined)
        setName(row.note.trim() || cat?.name || '')
        setPrice(inputAmount(row.amountFen).replace(/\.00$/, ''))
        setPurchaseDate(row.date)
        if (!imageId || imageId === pickedBill?.imageId) replaceImage(row.imageId)
        const matchedKind = gearKindForCategory(cat)
        const kind = matchedKind === 'device' && row.itemId === 'digital-2' ? 'hardware' : matchedKind
        if (!parent && kind && categories.some(c => c.id === kind)) setKind(kind)
        setSyncPurchase(false)
        setPartsOnly(false)
        setPickingBill(undefined)
      }} />}</DialogPresence>
    <DialogPresence>
      {photoMenu && <Sheet key="cover" title="装备封面" compact close={() => setPhotoMenu(false)}>
        <div className="sheet-scroll gear-fields">
          <div className="gear-field-pair">
            <label className="secondary-button upload-field"><Icon name="image" />相册
              <input type="file" aria-label="相册" accept="image/*" onChange={pickImage} />
            </label>
            <label className="secondary-button upload-field"><RecordIcon name="camera" />拍照
              <input type="file" aria-label="拍照" accept="image/*" capture="environment" onChange={pickImage} />
            </label>
          </div>
          {imageId && <button type="button" className="secondary-button" onClick={() => {
            setPhotoMenu(false); adjust(imageId)
          }}>调整构图</button>}
          <button type="button" className="secondary-button" onClick={() => {
            setPhotoMenu(false); setPickingIcon(true)
          }}><IconBadge appearance={appearance} size={26} />选择图标</button>
          {icon && !imageId && <details><summary>主题色</summary>
            <IconColorPicker color={color} onColor={setColor} />
          </details>}
          {imageId && <button type="button" className="secondary-button danger-text" onClick={() => {
            replaceImage(undefined); imageTask.clearError(); setPhotoMenu(false)
          }}>移除照片</button>}
        </div>
      </Sheet>}
      {pickingIcon && <Sheet key="icon" title="装备图标" close={() => setPickingIcon(false)}>
        <div className="sheet-scroll icon-library">
          <IconPicker brandFirst value={resolveIcon(appearance).id} onChange={applyIcon} />
        </div>
        <footer className="sheet-footer">
          <button className="secondary-button" type="button" onClick={() => applyIcon()}>跟随分类</button>
        </footer>
      </Sheet>}
    </DialogPresence>
  </>
}

export function GearBillPicker({ data, today, sale = false, pick, close }: {
  data: BookData; today: string; sale?: boolean; pick: (bill: Bill) => void; close: () => void
}) {
  const repository = useRepository()
  const [billQuery, setBillQuery] = useState('')
  const [limit, setLimit] = useState(60)
  const [pool, setPool] = useState<Bill[]>([])
  const { compactMoney } = useDisplayMoney()
  const targetCategoryIds = useMemo(
    () => sale
      ? data.categories.filter(row => row.type === 'income').map(row => row.id)
      : data.categories.filter(row => !!gearKindForCategory(row)).map(row => row.id),
    [data.categories, sale],
  )
  const targetCategoryKey = targetCategoryIds.join('\0')
  useEffect(() => {
    let active = true
    void repository.readBillsByCategories(targetCategoryIds, '', today).then(rows => {
      if (active) setPool(rows)
    })
    return () => { active = false }
  }, [repository, targetCategoryKey, today])
  const candidateBills = useMemo(() => {
    const collectedIds = new Set(data.gear.flatMap(row => [...(row.purchaseBillIds ?? []), row.soldBillId]))
    const byCat = new Map(data.categories.map(row => [row.id, row]))
    const term = searchKey(billQuery)
    return pool
      .filter(row => {
        if (row.type !== (sale ? 'income' : 'expense') || row.subscriptionId || collectedIds.has(row.id) || row.date > today) return false
        const cat = byCat.get(row.categoryId)
        const target = gearKindForCategory(cat)
        if (!sale && (!target || (target === 'vehicle' && row.itemId !== 'vehicle-purchase'))) return false
        if (!term) return true
        return searchKey([row.date, row.note, cat?.name ?? '', inputAmount(row.amountFen)].join(' ')).includes(term)
      })
      .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0) || (a.createdAt < b.createdAt ? 1 : a.createdAt > b.createdAt ? -1 : 0))
  }, [sale, today, pool, data.gear, data.categories, billQuery])
  return <Sheet title={sale ? '选择出售收入' : '选择购入支出'} close={close}>
    <div className="sheet-scroll gear-fields">
      <label className="search-field"><Icon name="search" size={18} />
        <input type="search" placeholder="搜索备注、分类、日期或金额" value={billQuery}
          onChange={event => { setBillQuery(event.target.value); setLimit(60) }} />
      </label>
      {candidateBills.length ? candidateBills.slice(0, limit).map(row => {
        const cat = data.categories.find(c => c.id === row.categoryId)
        return <button type="button" className="record-row" key={row.id} onClick={() => pick(row)}>
          <IconBadge appearance={{ icon: gearBillIcon(cat, row.itemId) }} />
          <span className="row-copy"><strong>{row.note || cat?.name}</strong><small>{row.date} · {cat?.name}</small></span>
          <strong className="row-money">{compactMoney(row.amountFen)}</strong>
        </button>
      }) : <Empty icon={<Icon name="receipt" />} title={sale ? '没有可关联的收入' : '没有可关联的装备支出'} />}
      {candidateBills.length > limit && <button className="secondary-button" type="button" onClick={() => setLimit(limit + 60)}>更早的账单</button>}
    </div>
  </Sheet>
}
