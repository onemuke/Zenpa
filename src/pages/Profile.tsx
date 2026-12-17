import { MonthlyReminderEditor } from '../ui/MonthlyReminderEditor'
import { ExchangeRates } from '../ui/ExchangeRates'
import { Wordmark } from '../ui/Startup'
import television from '../assets/zenpa-tv.webp'
import { Capacitor } from '@capacitor/core'
import { hapticsEnabled, setHapticsEnabled, setSoundEnabled, soundEnabled } from '../native/feedback'
import { lazy, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import type { ChangeEvent, CSSProperties } from 'react'
import { categoryIconFallback, resolveIcon } from '../data/icon-catalog'
import type { IconColor } from '../data/icon-catalog'
import { createZip, readZip, type BackupFiles } from '../data/archive'
import { createCsv } from '../data/backup'
import { budgetPace, budgetsForMonth, budgetUsage, monthlySpending } from '../data/budgets'
import { compareReminders, defaultMonthlyTime, validReminderTime } from '../data/reminders'
import { compactMoney, localDate } from '../data/format'
import { imageRepository, workspaceRepository } from '../data/repository'
import { APP_VERSION, billTypeLabels } from '../data/model'
import type { BillType, Category, CategoryItem, MonthlyReminder, Snapshot } from '../data/model'
import { getAutoBackupState, listAutoBackups, observeAutoBackup, readAutoBackupFile, writeAutoBackup, type AutoBackupFile } from '../native/auto-backup'
import { exportBinaryFile, exportTextFile } from '../native/file-export'
import { notificationsEnabled, notificationPermissionEvent, requestZenpaNotifications } from '../native/notifications'
import { setSkipStartup, usePrivacyMode, useSkipStartup } from '../native/preferences'
import { DialogPresence, useAnimationPreference } from '../ui/animation'
import { useRepository } from '../ui/RepositoryProvider'
import { Confirm, Sheet, SubHeader, useAction } from '../ui/controls'
import { Templates } from './Templates'
import { AppearancePicker, CategoryBadge, Icon, IconPicker, RecordIcon } from '../ui/icons'
import { P4HeroTitle, SwitchTabs } from '../ui/p4'
import { SortableList } from '../ui/SortableList'
import { BudgetUsage } from './Budgets'

const CsvImport = lazy(() => import('./CsvImport').then(module => ({ default: module.CsvImport })))

export type ProfileSection = 'categories' | 'backup' | 'settings' | 'reminders' | 'about' | 'templates' | 'import'
const sectionGroups = [
  { label: '账本管理', entries: [
    { id: 'categories', name: '分类管理', icon: 'categories' },
    { id: 'templates', name: '记账模板', icon: 'bookmark' },
    { id: 'reminders', name: '记账提醒', icon: 'bell' },
    { id: 'backup', name: '数据管理', icon: 'database' },
  ] },
  { label: '应用', entries: [
    { id: 'settings', name: '设置', icon: 'settings' },
    { id: 'about', name: '关于钱波', icon: 'info' },
  ] },
] as const
const profileCount = new Intl.NumberFormat('zh-CN')

export function Profile({ data, today, section, navigate, notify, openLedger }: {
  data: Snapshot; today: string; section?: ProfileSection; navigate: (value?: ProfileSection | 'budgets') => void
  notify: (value: string) => void; openLedger?: () => void
}) {
  if (section === 'categories') return <Categories data={data} back={() => navigate()} notify={notify} />
  if (section === 'templates') return <Templates data={data} back={() => navigate()} notify={notify} />
  if (section === 'backup') return <Backup data={data} back={() => navigate()} notify={notify} importCsv={() => navigate('import')} />
  if (section === 'import') return <CsvImport data={data} back={() => navigate('backup')} openLedger={openLedger} />
  if (section === 'about') return <About back={() => navigate()} />
  if (section === 'reminders') return <Reminders data={data} today={today} back={() => navigate()} notify={notify} />
  if (section === 'settings') return <Settings data={data} back={() => navigate()} notify={notify} />

  const reminder = data.settings.reminder
  const enabledCount = Number(!!reminder.enabledSince) + (reminder.schedules ?? []).filter(row => row.enabled).length
  const totals = [
    { label: '记账天数', value: new Set(data.bills.map(row => row.date)).size, unit: '天' },
    { label: '累计笔数', value: data.bills.length, unit: '笔' },
  ]

  return (
    <div className="profile-home">
      <header className="profile-hero">
        <P4HeroTitle title="我的" />
        <dl className="profile-totals">
          {totals.map(({ label, value, unit }) => {
            const formatted = profileCount.format(value)
            return <div key={label}>
              <dt className="profile-label">{label}</dt>
              <dd><strong style={{ '--profile-number-width': formatted.length * .7 } as CSSProperties}>{formatted}</strong><small>{unit}</small></dd>
            </div>
          })}
        </dl>
      </header>
      <MonthlyBudget data={data} today={today} open={() => navigate('budgets')} />
      {sectionGroups.map(({ label, entries }) => (
        <section className="card profile-links" key={label} aria-label={label}>
          {entries.map(({ id, name, icon }) => <button className="record-row profile-entry" key={id}
            type="button" onClick={() => navigate(id)}>
            <span className="record-icon"><Icon name={icon} /></span>
            <span className="row-copy"><strong>{name}</strong></span>
            {id === 'reminders' && enabledCount > 0 && <small className="reminder-count">{enabledCount} 项开启</small>}
            <Icon name="caret-right" size={16} className="row-chevron" />
          </button>)}
        </section>
      ))}
    </div>
  )
}

function MonthlyBudget({ data, today, open }: { data: Snapshot; today: string; open: () => void }) {
  const privacy = usePrivacyMode()
  const month = today.slice(0, 7)
  const budget = budgetsForMonth(data.budgets, month).find(row => !row.categoryId)
  if (!budget) return <button type="button" className="card record-row profile-entry profile-budget-entry" onClick={open}>
    <span className="record-icon"><Icon name="gauge" /></span>
    <span className="row-copy"><strong>设置本月预算</strong></span>
    <Icon name="caret-right" size={17} className="row-chevron" />
  </button>

  const usage = budgetUsage(budget, monthlySpending(data.bills, month), budgetPace(today).percent)
  const { remaining, over } = usage
  return <button type="button" className="card profile-budget-card" data-over={over} onClick={open}>
    <span className="profile-budget-heading">
      <strong>{over ? '本月超支' : '本月剩余预算'}</strong>
      <strong className="profile-budget-amount">{privacy ? '••••' : compactMoney(over ? -remaining : remaining)}</strong>
      <Icon name="caret-right" size={18} />
    </span>
    <BudgetUsage usage={usage} />
  </button>
}

function Categories({ data, back, notify }: { data: Snapshot; back: () => void; notify: (value: string) => void }) {
  const repository = useRepository()
  const [type, setType] = useState<BillType>('expense')
  const [editing, setEditing] = useState<Category | 'new' | null>(null)
  const task = useAction()
  const rows = data.categories.filter(row => row.type === type)
  return (
    <>
      <SubHeader title="分类管理" back={back} action={<button type="button" aria-label="新增分类"
        className="icon-button" onClick={() => setEditing('new')}><Icon name="plus" size={21} /></button>}>
        <SwitchTabs label="收支类型" options={billTypeLabels} value={type} onChange={setType} />
      </SubHeader>
      <SortableList key={type} items={rows} busy={task.busy}
        move={(row, distance) => void task.run(() => repository.moveCategory(row, distance))}>
        {row => <button type="button" className="record-row" onClick={() => setEditing(row)}>
          <CategoryBadge category={row} />
          <span className="row-copy"><strong>{row.name}</strong>{!!row.items?.length && <small>{row.items.length} 个项目</small>}</span>
        </button>}
      </SortableList>
      {task.error && <p className="form-error" role="alert">{task.error}</p>}
      <DialogPresence>{editing && <CategoryEditor key="category" item={editing === 'new' ? undefined : editing} type={type} close={() => setEditing(null)} notify={notify} />}</DialogPresence>
    </>
  )
}

function CategoryEditor({ item, type, close, notify }: { item?: Category; type: BillType; close: () => void; notify: (value: string) => void }) {
  const repository = useRepository()
  const [name, setName] = useState(item?.name ?? '')
  const [icon, setIcon] = useState(() => resolveIcon(item, categoryIconFallback(type)).id)
  const [color, setColor] = useState<IconColor | undefined>(item?.color)
  const [items, setItems] = useState(item?.items ?? [])
  const [draft, setDraft] = useState<CategoryItem>()
  const [confirm, setConfirm] = useState(false)
  const task = useAction()
  return (
    <>
      <Sheet title={item ? '编辑分类' : '新增分类'} close={close} compact busy={task.busy}>
        <form className="sheet-form" onSubmit={event => {
          event.preventDefault()
          void task.run(async () => { await repository.saveCategory({ name, icon, color, type, items: type === 'expense' ? items : undefined }, item?.id); close(); notify('分类已保存') })
        }}>
          <div className="sheet-scroll field-grid">
            <label className="field full-field">名称<input required maxLength={24} value={name} onChange={event => setName(event.currentTarget.value)} /></label>
            {type === 'expense' && <section className="full-field category-items">
              <strong>常用项目</strong>
              <div className="item-chips">
                {items.map(row => <button type="button" key={row.id} onClick={() => setDraft(row)}>
                  {row.icon && <RecordIcon name={row.icon} size={22} />}<span>{row.name}</span>
                </button>)}
                <button type="button" onClick={() => setDraft({ id: '', name: '' })}><Icon name="plus" size={16} />添加项目</button>
              </div>
            </section>}
            <div className="full-field"><AppearancePicker value={icon} color={color} onIcon={setIcon} onColor={setColor} /></div>
            {task.error && <p className="form-error full-field" role="alert">{task.error}</p>}
          </div>
          <footer className="sheet-footer">
            {item && <button type="button" className="icon-button danger-text" aria-label="删除分类" disabled={task.busy}
              onClick={() => setConfirm(true)}><Icon name="delete" size={20} /></button>}
            <button className="primary-button" type="submit" disabled={task.busy}>{task.busy ? '保存中…' : '保存分类'}</button>
          </footer>
        </form>
      </Sheet>
      <DialogPresence>{draft && <ItemEditor key="item" draft={draft} items={items} close={() => setDraft(undefined)}
        update={rows => { setItems(rows); setDraft(undefined) }} />}</DialogPresence>
      <DialogPresence>{item && confirm && <Confirm key="category-delete" title={`删除「${item.name}」？`} description="该分类将从分类列表移除。"
        actionLabel="删除分类" close={() => setConfirm(false)} action={async () => { await repository.deleteCategory(item); close(); notify('分类已删除') }} />}</DialogPresence>
    </>
  )
}

function Backup({ data, back, notify, importCsv }: { data: Snapshot; back: () => void; notify: (value: string) => void; importCsv: () => void }) {
  const repository = useRepository()
  const backup = useSyncExternalStore(observeAutoBackup, getAutoBackupState)
  const autoTask = useAction()
  const [restore, setRestore] = useState<BackupFiles | null>(null)
  const [clearConfirm, setClearConfirm] = useState(false)
  const [autoFiles, setAutoFiles] = useState<AutoBackupFile[]>([])
  const [operation, setOperation] = useState('')
  const fileInput = useRef<HTMLInputElement>(null)
  const task = useAction()
  const isNative = Capacitor.isNativePlatform()

  useEffect(() => {
    if (!isNative) return
    void listAutoBackups().then(setAutoFiles)
  }, [isNative, backup.at])

  const [storage, setStorage] = useState({ bytes: 0, count: 0 })
  useEffect(() => {
    let active = true
    void imageRepository.stats().then(stats => { if (active) setStorage(stats) })
    return () => { active = false }
  }, [data])
  const dataBytes = useMemo(() => new Blob([JSON.stringify(data)]).size, [data])
  const storageMb = (storage.bytes + dataBytes) / (1024 * 1024)

  function pick(event: ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0]
    event.currentTarget.value = ''
    if (!file) return
    void task.run(async () => {
      setOperation('正在检查备份文件…')
      setRestore(await readZip(file))
    })
  }
  return (
    <>
      <SubHeader title="数据管理" back={back} />
      <section className="card profile-menu">
        <h2 className="manage-label">本地备份</h2>
        <button type="button" className="record-row" disabled={task.busy}
          onClick={() => void task.run(async () => {
            setOperation('正在准备备份…')
            const message = await exportBinaryFile(
              `钱波-备份-${localDate()}.zip`,
              await createZip(await workspaceRepository.backupFiles()),
              '分享或保存钱波备份',
            )
            notify(message)
          })}>
          <span className="record-icon"><Icon name="download" size={20} /></span>
          <span className="row-copy"><strong>保存完整备份</strong><small>账单、契约、装备、设置与图片</small></span>
        </button>
        <button type="button" className="record-row" disabled={task.busy} onClick={() => fileInput.current?.click()}>
          <span className="record-icon"><Icon name="upload" size={20} /></span>
          <span className="row-copy"><strong>恢复备份</strong><small>选择钱波 ZIP 备份文件</small></span>
        </button>
        <input ref={fileInput} type="file" hidden accept={isNative ? undefined : '.zip,application/zip'} onChange={pick} />
      </section>
      <section className="card profile-menu">
        <h2 className="manage-label">账单表格</h2>
        <button type="button" className="record-row" disabled={task.busy}
          onClick={() => void task.run(async () => {
            setOperation('正在读取账单…')
            const message = await exportTextFile(
              `钱波-账单-${localDate()}.csv`,
              createCsv(await repository.readSnapshot()),
              'text/csv;charset=utf-8',
              '分享或保存账单表格',
            )
            notify(message)
          })}>
          <span className="record-icon"><Icon name="csv" size={20} /></span>
          <span className="row-copy"><strong>导出账单</strong><small>保存或分享 CSV 表格</small></span>
        </button>
        <button type="button" className="record-row" disabled={task.busy} onClick={importCsv}>
          <span className="record-icon"><Icon name="upload" size={20} /></span>
          <span className="row-copy"><strong>导入账单</strong><small>从鲨鱼记账等表格导入</small></span>
          <Icon name="caret-right" size={16} className="row-chevron" />
        </button>
      </section>
      {isNative && <section className="card settings-card settings-group">
        <h2 className="manage-label">自动备份</h2>
        <div className="auto-backup">
          <div className="row-copy">
            <strong>Documents/Zenpa/</strong>
            <small>{backup.at ? '上次备份 ' + new Date(backup.at).toLocaleString('zh-CN') : '尚未备份'}
              {backup.failed && ' · 待重试'}</small>
          </div>
          <button type="button" className="secondary-button" disabled={autoTask.busy}
            onClick={() => void autoTask.run(async () => {
              const ok = await writeAutoBackup(true)
              if (ok) void listAutoBackups().then(setAutoFiles)
              notify(ok ? '备份已保存' : '备份未完成')
            })}>
            {autoTask.busy ? '备份中…' : '立即备份'}
          </button>
        </div>
        {autoFiles.length > 0 && <div className="auto-backup-files">
          {autoFiles.map(file => <div key={file.name} className="auto-backup-file">
            <span className="row-copy"><strong>{file.day}</strong><small>{file.name}</small></span>
            <button type="button" className="secondary-button" disabled={task.busy}
              onClick={() => void task.run(async () => {
                setOperation('正在读取自动备份…')
                setRestore(await readAutoBackupFile(file.name))
              })}>恢复</button>
          </div>)}
        </div>}
      </section>}
      <section className="card settings-card settings-group backup-storage">
        <div className="version-row">
          <span>本地数据占用</span>
          <span>{data.bills.length} 笔 · {storage.count} 图 · {storageMb < 0.1 ? '< 0.1' : storageMb.toFixed(1)} MB</span>
        </div>
        <button type="button" className="secondary-button danger-text backup-clear-button" disabled={task.busy}
          onClick={() => setClearConfirm(true)}>
          <Icon name="delete" size={17} />清空全部记录
        </button>
      </section>
      {task.busy && <p className="quiet-row" role="status">{operation}</p>}
      {task.error && <p className="form-error" role="alert">{task.error}</p>}
      <DialogPresence>{restore && <Confirm key="restore" title="覆盖并恢复本地数据？"
        description={'此设备上的本地数据将被备份替换。备份包含 '
          + restore.data.books.reduce((sum, book) => sum + book.data.bills.length, 0) + ' 笔账单。'}
        actionLabel="覆盖并恢复" close={() => setRestore(null)}
        action={async () => { await workspaceRepository.restoreWorkspace(restore.data, restore.images); notify('账本已恢复') }} />}</DialogPresence>
      <DialogPresence>{clearConfirm && <Confirm key="clear-book" title="清空全部记录？"
        description={`将清空 ${data.bills.length} 笔账单以及契约、装备、预算和模板（保留分类与设置），建议先保存一份备份。`}
        actionLabel="确认清空" close={() => setClearConfirm(false)}
        action={async () => { await repository.clearBookData(); notify('全部记录已清空') }} />}</DialogPresence>
    </>
  )
}

function About({ back }: { back: () => void }) {
  return <>
    <SubHeader title="关于钱波" back={back} />
    <section className="about-zenpa">
      <div className="startup-mark" aria-hidden="true">
        <img src={television} alt="" />
        <Wordmark />
      </div>
      <h2>钱波</h2>
      <p>感受金钱的电波</p>
      <div className="about-version">v{APP_VERSION}</div>
    </section>
  </>
}

function Settings({ data, back, notify }: { data: Snapshot; back: () => void; notify: (value: string) => void }) {
  const [sound, setSound] = useState(soundEnabled)
  const [haptics, setHaptics] = useState(hapticsEnabled)
  const skipStartup = useSkipStartup()
  const [fxOpen, setFxOpen] = useState(false)
  const repository = useRepository()
  const task = useAction()
  const motion = useAnimationPreference()
  return (
    <>
      <SubHeader title="设置" back={back} />
      {task.error && <p className="form-error" role="alert">{task.error}</p>}
      <section className="card settings-card settings-group" aria-labelledby="entry-settings-title">
        <h2 id="entry-settings-title" className="manage-label">记账偏好</h2>
        <label className="setting-toggle">
          <span><strong>推荐历史备注</strong></span>
          <input type="checkbox" role="switch" checked={data.settings.suggestionsEnabled} disabled={task.busy}
            onChange={event => {
              const enabled = event.currentTarget.checked
              void task.run(() => repository.saveSuggestionsEnabled(enabled))
            }} />
        </label>
        <button className="setting-toggle" type="button" onClick={() => setFxOpen(true)}>
          <strong>外币汇率</strong><Icon name="caret-right" size={17} />
        </button>
      </section>
      <section className="card settings-card settings-group" aria-labelledby="display-title">
        <h2 id="display-title" className="manage-label">显示与动效</h2>
        <label className="setting-toggle">
          <span><strong>跳过开屏动画</strong></span>
          <input type="checkbox" role="switch" checked={skipStartup}
            onChange={event => setSkipStartup(event.currentTarget.checked)} />
        </label>
        <label className="setting-toggle">
          <span><strong>减少动态效果</strong>{motion.systemReduced && <small>跟随系统设置</small>}</span>
          <input type="checkbox" role="switch" checked={motion.reduced} disabled={motion.systemReduced}
            aria-label="减少动态效果" onChange={event => motion.setReduced(event.currentTarget.checked)} />
        </label>
      </section>
      <section className="card settings-card settings-group" aria-labelledby="feel-settings-title">
        <h2 id="feel-settings-title" className="manage-label">声音与振动</h2>
        <label className="setting-toggle">
          <span><strong>按键音效</strong></span>
          <input type="checkbox" role="switch" checked={sound}
            onChange={event => { setSound(event.currentTarget.checked); setSoundEnabled(event.currentTarget.checked) }} />
        </label>
        {Capacitor.isNativePlatform() && <label className="setting-toggle">
          <span><strong>按键振动</strong></span>
          <input type="checkbox" role="switch" checked={haptics}
            onChange={event => { setHaptics(event.currentTarget.checked); setHapticsEnabled(event.currentTarget.checked) }} />
        </label>}
      </section>
      <DialogPresence>{fxOpen && <ExchangeRates close={() => setFxOpen(false)} notify={notify} />}</DialogPresence>
    </>
  )
}

function Reminders({ data, today, back, notify }: { data: Snapshot; today: string; back: () => void; notify: (value: string) => void }) {
  const [allowed, setAllowed] = useState<boolean>()
  const repository = useRepository()
  const task = useAction()
  const reminder = data.settings.reminder
  const isNative = Capacitor.isNativePlatform()

  useEffect(() => {
    if (!isNative) return
    const refresh = () => void notificationsEnabled().then(setAllowed)
    refresh()
    window.addEventListener(notificationPermissionEvent, refresh)
    document.addEventListener('visibilitychange', refresh)
    return () => {
      window.removeEventListener(notificationPermissionEvent, refresh)
      document.removeEventListener('visibilitychange', refresh)
    }
  }, [isNative])

  return <>
    <SubHeader title="记账提醒" back={back} />
    {task.error && <p className="form-error" role="alert">{task.error}</p>}
    {allowed === false && <button type="button" className="secondary-button"
      onClick={() => void requestZenpaNotifications(notify)}>开启系统通知</button>}
    <section className="card settings-card settings-group" aria-labelledby="reminder-settings-title">
      <h2 id="reminder-settings-title" className="manage-label">每日提醒</h2>
      <label className="setting-toggle">
        <span><strong>每天提醒我记账</strong></span>
        <input type="checkbox" role="switch" checked={reminder.enabledSince !== null} disabled={task.busy}
          onChange={event => {
            const enabled = event.currentTarget.checked
            void task.run(async () => {
              await repository.saveReminder({ enabled })
              if (enabled) void requestZenpaNotifications(notify)
            })
          }} />
      </label>
      {reminder.enabledSince !== null && <label className="setting-toggle reminder-time"><strong>提醒时间</strong>
        <input type="time" value={reminder.time} disabled={task.busy} onChange={event => {
          const time = event.currentTarget.value
          if (validReminderTime(time)) void task.run(() => repository.saveReminder({ time }))
        }} />
      </label>}
    </section>
    <MonthlyReminders data={data} today={today} notify={notify} />
  </>
}

function MonthlyReminders({ data, today, notify }: { data: Snapshot; today: string; notify: (value: string) => void }) {
  const repository = useRepository()
  const task = useAction()
  const [editing, setEditing] = useState<'new' | MonthlyReminder | null>(null)
  const privacy = usePrivacyMode()
  const schedules = [...(data.settings.reminder.schedules ?? [])].sort(compareReminders)

  return <section className="card settings-card settings-group monthly-settings" aria-labelledby="monthly-settings-title">
    <div className="section-heading">
      <h2 className="manage-label" id="monthly-settings-title">固定收支提醒</h2>
      {schedules.length > 0 && <button type="button" className="icon-button" aria-label="新增固定收支提醒" disabled={task.busy} onClick={() => setEditing('new')}>
        <Icon name="plus" size={20} />
      </button>}
    </div>
    {!schedules.length && <button className="setting-toggle" type="button" onClick={() => setEditing('new')}>
      添加提醒<Icon name="plus" size={16} />
    </button>}
    {schedules.length > 0 && <ul className="monthly-settings-list">
      {schedules.map(row => {
        const category = data.categories.find(item => item.id === row.categoryId)
        return <li key={row.id}>
          <button type="button" className="monthly-settings-edit" aria-label={`编辑${row.title}`} disabled={task.busy} onClick={() => setEditing(row)}>
            <CategoryBadge category={category} className="record-icon" size={20} />
            <span className="row-copy">
              <strong>{row.title}</strong>
              <small>每月 {row.dayOfMonth} 日 {row.time ?? defaultMonthlyTime}{row.amountFen !== undefined && ` · ${privacy ? '••••' : compactMoney(row.amountFen)}`}</small>
            </span>
            <Icon name="caret-right" size={15} />
          </button>
          <label className="monthly-settings-switch">
            <input type="checkbox" role="switch" aria-label={`启用${row.title}`} checked={row.enabled} disabled={task.busy}
              onChange={event => {
                const enabled = event.currentTarget.checked
                void task.run(async () => {
                  await repository.setMonthlyReminderEnabled(row.id, enabled)
                  if (enabled) void requestZenpaNotifications(notify)
                })
              }} />
          </label>
        </li>
      })}
    </ul>}
    {task.error && <p className="form-error" role="alert">{task.error}</p>}
    <DialogPresence>{editing && <MonthlyReminderEditor key={editing === 'new' ? 'new' : editing.id}
      item={editing === 'new' ? undefined : editing} data={data} today={today} close={() => setEditing(null)} notify={notify} />}</DialogPresence>
  </section>
}

function ItemEditor({ draft, items, close, update }: {
  draft: CategoryItem; items: CategoryItem[]; close: () => void; update: (items: CategoryItem[]) => void
}) {
  const [name, setName] = useState(draft.name)
  const [icon, setIcon] = useState(draft.icon)
  const [confirm, setConfirm] = useState(false)
  const duplicate = items.some(row => row.id !== draft.id && row.name === name.trim())
  return <>
    <Sheet title={draft.id ? '编辑项目' : '添加项目'} close={close} compact>
      <form className="sheet-form" onSubmit={event => {
        event.preventDefault()
        if (!name.trim() || duplicate) return
        const row = { ...draft, name: name.trim(), icon }
        update(draft.id ? items.map(item => item.id === draft.id ? row : item)
          : [...items, { ...row, id: crypto.getRandomValues(new Uint32Array(4)).join('-') }])
      }}>
        <div className="sheet-scroll field-grid">
          <label className="field full-field">项目名称<input required maxLength={16} value={name}
            onChange={event => setName(event.currentTarget.value)} /></label>
          {duplicate && <p className="form-error full-field">项目名称已存在</p>}
          <div className="full-field item-chips">
            <button type="button" aria-pressed={!icon} onClick={() => setIcon(undefined)}>仅文字</button>
            {icon && <button type="button" aria-pressed="true" onClick={() => setIcon(undefined)}>
              <RecordIcon name={icon} size={24} />{resolveIcon({ icon }).label}<Icon name="close" size={16} />
            </button>}
          </div>
          <div className="full-field"><IconPicker value={icon ?? ''} onChange={setIcon} /></div>
        </div>
        <footer className="sheet-footer">
          {draft.id && <button type="button" className="icon-button danger-text" aria-label="删除项目"
            onClick={() => setConfirm(true)}><Icon name="delete" size={20} /></button>}
          <button type="submit" className="primary-button" disabled={!name.trim() || duplicate}>完成</button>
        </footer>
      </form>
    </Sheet>
    <DialogPresence>{confirm && <Confirm key="remove" title={'删除「' + draft.name + '」？'} description="保存分类后生效。"
      actionLabel="删除项目" close={() => setConfirm(false)} action={async () => update(items.filter(row => row.id !== draft.id))} />}</DialogPresence>
  </>
}
