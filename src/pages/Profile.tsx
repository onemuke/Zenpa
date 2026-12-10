import { Capacitor } from '@capacitor/core'
import { hapticsEnabled, setHapticsEnabled, setSoundEnabled, soundEnabled } from '../native/feedback'
import { lazy, Suspense, useRef, useState, useSyncExternalStore } from 'react'
import type { ChangeEvent } from 'react'
import { categoryIconFallback, resolveIcon } from '../data/icon-catalog'
import type { IconColor } from '../data/icon-catalog'
import { assetPositions } from '../data/assets'
import { createBackup, createCsv, readBackup } from '../data/backup'
import { budgetUsage, monthlySpending } from '../data/budgets'
import { validReminderTime } from '../data/reminders'
import { inputAmount, localDate, money, parseAmount } from '../data/format'
import { workspaceRepository } from '../data/repository'
import { APP_VERSION } from '../data/model'
import type { BillType, Category, MonthlyReminder, Snapshot, WorkspaceBackup } from '../data/model'
import { getAutoBackupState, observeAutoBackup, writeAutoBackup } from '../native/auto-backup'
import { requestBookieNotifications } from '../native/notifications'
import { DialogPresence, useAnimationPreference } from '../ui/animation'
import { useRepository } from '../ui/RepositoryProvider'
import { Confirm, Select, Sheet, SubHeader, TypeSwitch, useAction } from '../ui/controls'
import { Accounts } from './Accounts'
import { Templates } from './Templates'
import { CsvImport } from './CsvImport'
import { AppearancePicker, CategoryBadge, Icon } from '../ui/icons'
import { Impact, P4HeroTitle, Spark } from '../ui/p4'

const Assets = lazy(() => import('./Assets'))

export type ProfileSection = 'accounts' | 'categories' | 'backup' | 'settings' | 'templates' | 'assets' | 'import'
const sections = [
  { id: 'accounts', name: '账户管理', icon: 'wallet' },
  { id: 'categories', name: '分类管理', icon: 'categories' },
  { id: 'templates', name: '记账模板', icon: 'bookmark' },
  { id: 'backup', name: '数据备份', icon: 'database' },
  { id: 'settings', name: '设置', icon: 'settings' },
] as const

export function Profile({ data, today, section, navigate, notify }: {
  data: Snapshot; today: string; section?: ProfileSection; navigate: (value?: ProfileSection | 'budgets') => void; notify: (value: string) => void
}) {
  if (section === 'accounts') return <Accounts data={data} back={() => navigate()} notify={notify} />
  if (section === 'assets') return <Suspense fallback={<p className="load-state" role="status">正在加载资产…</p>}>
    <Assets data={data} back={() => navigate()} />
  </Suspense>
  if (section === 'categories') return <Categories data={data} back={() => navigate()} notify={notify} />
  if (section === 'templates') return <Templates data={data} back={() => navigate()} notify={notify} />
  if (section === 'backup') return <Backup back={() => navigate()} notify={notify} importCsv={() => navigate('import')} />
  if (section === 'import') return <CsvImport data={data} back={() => navigate('backup')} notify={notify} />
  if (section === 'settings') return <Settings data={data} today={today} back={() => navigate()} notify={notify} />

  const { net, totalAssets, totalLiabilities } = assetPositions(data, today)
  const totals = [
    { label: '记账总天数', value: new Set(data.bills.map(row => row.date)).size, unit: '天' },
    { label: '记账总笔数', value: data.bills.length, unit: '笔' },
  ]

  return (
    <>
      <header className="profile-hero">
        <P4HeroTitle title="我的" />
        <dl className="profile-totals">
          {totals.map(({ label, value, unit }) => <div key={label}>
            <dt>{label}</dt>
            <dd data-long={value > 999}>
              <Impact className="profile-total-impact" />
              <strong>{value}</strong><small>{unit}</small>
            </dd>
          </div>)}
        </dl>
      </header>
      <MonthlyBudget data={data} month={today.slice(0, 7)} open={() => navigate('budgets')} />
      <button type="button" className="card profile-card profile-assets" onClick={() => navigate('assets')}>
        <span className="profile-card-title">
          <strong>资产管家<Spark className="profile-asset-spark" /></strong><Icon name="caret-right" size={17} />
        </span>
        <span className="profile-asset-values">
          <span data-negative={net < 0n}><small>净资产</small><strong>{money(net)}</strong></span>
          <span><small>资产</small><strong>{money(totalAssets)}</strong></span>
          <span><small>负债</small><strong>{money(totalLiabilities)}</strong></span>
        </span>
      </button>
      <section className="profile-links" aria-label="账本管理">
        {sections.map(({ id, name, icon }) => <button className="record-row profile-entry" key={id}
          type="button" onClick={() => navigate(id)}>
          <span className="record-icon"><Icon name={icon} /></span>
          <span className="row-copy"><strong>{name}</strong></span>
          <Icon name="caret-right" size={16} className="row-chevron" />
        </button>)}
      </section>
    </>
  )
}

function MonthlyBudget({ data, month, open }: { data: Snapshot; month: string; open: () => void }) {
  const budgets = data.budgets.filter(row => row.month === month)
  const budget = budgets.find(row => row.categoryId === '') ?? {
    id: '', month, categoryId: '', amountFen: budgets.reduce((sum, row) => sum + row.amountFen, 0),
  }
  if (!budget.amountFen) return <button type="button" className="record-row profile-entry profile-budget-entry" onClick={open}>
    <span className="record-icon"><Icon name="gauge" /></span>
    <span className="row-copy"><strong>设置本月预算</strong></span>
    <Icon name="caret-right" size={17} className="row-chevron" />
  </button>

  const { limit, used, remaining, over } = budgetUsage(budget, monthlySpending(data.bills, month))
  const percent = over ? 0 : Number((remaining * 100n + limit / 2n) / limit)
  return <button type="button" className="card profile-card" onClick={open}>
    <span className="profile-card-title"><strong>本月总预算</strong><Icon name="caret-right" size={17} /></span>
    <span className="profile-budget-values" data-over={over}>
      <span className="profile-budget-ring">
        <svg viewBox="0 0 104 104" aria-hidden="true">
          <circle cx="52" cy="52" r="45" />
          {(over || percent > 0) && <circle cx="52" cy="52" r="45" pathLength="100"
            strokeDasharray={over ? '100 0' : percent + ' 100'} transform="rotate(-90 52 52)" />}
        </svg>
        <span>{over ? <strong>已超支</strong> : <><small>剩余</small><strong>{percent}%</strong></>}</span>
      </span>
      <span className="profile-budget-figures">
        <span><small>{over ? '超支金额' : '剩余预算'}</small><strong>{money(over ? -remaining : remaining)}</strong></span>
        <span><small>本月预算</small><strong>{money(limit)}</strong></span>
        <span><small>本月支出</small><strong>{money(used)}</strong></span>
      </span>
    </span>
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
      <SubHeader title="分类管理" back={back} action={<button type="button" className="primary-button header-action"
        onClick={() => setEditing('new')}><Icon name="plus" size={18} />新增分类</button>} />
      <div><TypeSwitch value={type} onChange={value => { if (value !== 'all') setType(value) }} /></div>
      <section className="card profile-menu" aria-label="分类排序">
        {rows.map((row, index) => <div className="category-row" key={row.id}>
          <button type="button" className="record-row" onClick={() => setEditing(row)}>
            <CategoryBadge category={row} />
            <span className="row-copy"><strong>{row.name}</strong></span>
          </button>
          <button type="button" className="icon-button" aria-label={`上移${row.name}`} disabled={index === 0 || task.busy}
            onClick={() => void task.run(() => repository.moveCategory(row, -1))}><Icon name="arrow-up" size={18} /></button>
          <button type="button" className="icon-button" aria-label={`下移${row.name}`} disabled={index === rows.length - 1 || task.busy}
            onClick={() => void task.run(() => repository.moveCategory(row, 1))}><Icon name="arrow-down" size={18} /></button>
        </div>)}
      </section>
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
  const [confirm, setConfirm] = useState(false)
  const task = useAction()
  return (
    <>
      <Sheet title={item ? '编辑分类' : '新增分类'} close={close} compact busy={task.busy}>
        <form className="sheet-form" onSubmit={event => {
          event.preventDefault()
          void task.run(async () => { await repository.saveCategory({ name, icon, color, type }, item?.id); close(); notify('分类已保存') })
        }}>
          <div className="sheet-scroll field-grid">
            <label className="field full-field">名称<input required maxLength={24} value={name} onChange={event => setName(event.currentTarget.value)} /></label>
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
      <DialogPresence>{item && confirm && <Confirm key="category-delete" title={`删除「${item.name}」？`} description="该分类将从分类列表移除。"
        actionLabel="删除分类" close={() => setConfirm(false)} action={async () => { await repository.deleteCategory(item); close(); notify('分类已删除') }} />}</DialogPresence>
    </>
  )
}

function download(filename: string, content: string, mime: string) {
  const url = URL.createObjectURL(new Blob([content], { type: mime }))
  const link = document.createElement('a')
  link.download = filename
  link.href = url
  document.body.append(link)
  link.click()
  link.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}

function Backup({ back, notify, importCsv }: { back: () => void; notify: (value: string) => void; importCsv: () => void }) {
  const repository = useRepository()
  const backup = useSyncExternalStore(observeAutoBackup, getAutoBackupState)
  const autoTask = useAction()
  const [restore, setRestore] = useState<WorkspaceBackup | null>(null)
  const [operation, setOperation] = useState('')
  const fileInput = useRef<HTMLInputElement>(null)
  const task = useAction()
  function pick(event: ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0]
    event.currentTarget.value = ''
    if (!file) return
    void task.run(async () => {
      setOperation('正在检查备份文件…')
      setRestore(readBackup(await file.text()))
    })
  }
  return (
    <>
      <SubHeader title="数据备份" back={back} />
      <section className="card profile-menu">
        <button type="button" className="record-row" disabled={task.busy}
          onClick={() => void task.run(async () => {
            setOperation('正在准备备份…')
            download(`Bookie-备份-${localDate()}.json`, createBackup(await workspaceRepository.createWorkspaceBackup()), 'application/json;charset=utf-8')
            notify('已开始下载 JSON 备份')
          })}>
          <span className="record-icon"><Icon name="download" size={20} /></span>
          <span className="row-copy"><strong>下载 JSON 备份</strong><small>完整本地数据（JSON）</small></span>
        </button>
        <button type="button" className="record-row" disabled={task.busy} onClick={() => fileInput.current?.click()}>
          <span className="record-icon"><Icon name="upload" size={20} /></span>
          <span className="row-copy"><strong>从 JSON 恢复</strong><small>选择 Bookie 导出的备份文件</small></span>
        </button>
        <input ref={fileInput} type="file" hidden accept=".json,application/json" onChange={pick} />
        <button type="button" className="record-row" disabled={task.busy}
          onClick={() => void task.run(async () => {
            setOperation('正在读取账单…')
            download(`Bookie-账单-${localDate()}.csv`, createCsv(await repository.readSnapshot()), 'text/csv;charset=utf-8')
            notify('已开始下载账单 CSV')
          })}>
          <span className="record-icon"><Icon name="csv" size={20} /></span>
          <span className="row-copy"><strong>导出账单 CSV</strong><small>账单明细表格（CSV）</small></span>
        </button>
        <button type="button" className="record-row" disabled={task.busy} onClick={importCsv}>
          <span className="record-icon"><Icon name="upload" size={20} /></span>
          <span className="row-copy"><strong>导入账单 CSV</strong><small>匹配字段并预览历史账单</small></span>
          <Icon name="caret-right" size={16} className="row-chevron" />
        </button>
      </section>
      {Capacitor.isNativePlatform() && <section className="card settings-card auto-backup">
        <div className="row-copy">
          <strong>自动备份</strong>
          <small>Documents/Bookie/</small>
          <small>{backup.at ? '上次备份 ' + new Date(backup.at).toLocaleString('zh-CN') : '尚未备份'}
            {backup.failed && ' · 待重试'}</small>
        </div>
        <button type="button" className="secondary-button" disabled={autoTask.busy}
          onClick={() => void autoTask.run(async () => notify(await writeAutoBackup(true) ? '备份已保存' : '备份未完成'))}>
          {autoTask.busy ? '备份中…' : '立即备份'}
        </button>
      </section>}
      {task.busy && <p className="quiet-row" role="status">{operation}</p>}
      {task.error && <p className="form-error" role="alert">{task.error}</p>}
      <DialogPresence>{restore && <Confirm key="restore" title="覆盖并恢复本地数据？"
        description={'此设备上的本地数据将被备份替换。备份包含 '
          + restore.books.reduce((sum, book) => sum + book.data.bills.length, 0) + ' 笔账单。'}
        actionLabel="覆盖并恢复" close={() => setRestore(null)}
        action={async () => { await workspaceRepository.restoreWorkspace(restore); notify('账本已恢复') }} />}</DialogPresence>
    </>
  )
}

function Settings({ data, today, back, notify }: { data: Snapshot; today: string; back: () => void; notify: (value: string) => void }) {
  const [sound, setSound] = useState(soundEnabled)
  const [haptics, setHaptics] = useState(hapticsEnabled)
  const repository = useRepository()
  const task = useAction()
  const motion = useAnimationPreference()
  const reminder = data.settings.reminder
  return (
    <>
      <SubHeader title="设置" back={back} />
      {task.error && <p className="form-error" role="alert">{task.error}</p>}
      <section className="card settings-card">
        <label className="field">默认记账账户<Select value={data.settings.defaultAccountId} disabled={task.busy}
          onChange={event => {
            const accountId = event.currentTarget.value
            void task.run(async () => { await repository.saveDefaultAccount(accountId); notify('默认账户已更新') })
          }}>
          {data.accounts.filter(row => !row.disabled).map(row => <option key={row.id} value={row.id}>{row.name}</option>)}
        </Select></label>
        <label className="setting-toggle">
          <span><strong>智能模板联想</strong></span>
          <input type="checkbox" role="switch" aria-label="智能模板联想" checked={data.settings.suggestionsEnabled} disabled={task.busy}
            onChange={event => {
              const enabled = event.currentTarget.checked
              void task.run(() => repository.saveSuggestionsEnabled(enabled))
            }} />
        </label>
        <label className="setting-toggle">
          <span><strong>每日记账提醒</strong></span>
          <input type="checkbox" role="switch" aria-label="每日记账提醒" checked={reminder.enabledSince !== null} disabled={task.busy}
            onChange={event => {
              const enabled = event.currentTarget.checked
              void task.run(async () => {
                await repository.saveReminder({ enabled })
                if (enabled) void requestBookieNotifications(notify)
              })
            }} />
        </label>
        {reminder.enabledSince !== null && <label className="field reminder-time">提醒时间
          <input type="time" value={reminder.time} disabled={task.busy} onChange={event => {
            const time = event.currentTarget.value
            if (validReminderTime(time)) void task.run(() => repository.saveReminder({ time }))
          }} />
        </label>}
        <MonthlyReminders data={data} today={today} notify={notify} />
        <label className="setting-toggle">
          <span><strong>减少动态效果</strong>{motion.systemReduced && <small>跟随系统设置</small>}</span>
          <input type="checkbox" role="switch" checked={motion.reduced} disabled={motion.systemReduced}
            aria-label="减少动态效果" onChange={event => motion.setReduced(event.currentTarget.checked)} />
        </label>
        <label className="setting-toggle">
          <span><strong>按键音效</strong></span>
          <input type="checkbox" role="switch" checked={sound}
            onChange={event => { setSound(event.currentTarget.checked); setSoundEnabled(event.currentTarget.checked) }} />
        </label>
        {Capacitor.isNativePlatform() && <label className="setting-toggle">
          <span><strong>触觉震动</strong></span>
          <input type="checkbox" role="switch" checked={haptics}
            onChange={event => { setHaptics(event.currentTarget.checked); setHapticsEnabled(event.currentTarget.checked) }} />
        </label>}
        <div className="version-row"><span>应用版本</span><span>{APP_VERSION}</span></div>
      </section>
    </>
  )
}

function MonthlyReminders({ data, today, notify }: { data: Snapshot; today: string; notify: (value: string) => void }) {
  const repository = useRepository()
  const task = useAction()
  const [editing, setEditing] = useState<'new' | MonthlyReminder | null>(null)
  const schedules = data.settings.reminder.schedules ?? []

  return <section className="card monthly-settings" aria-labelledby="monthly-settings-title">
    <div className="section-heading">
      <h3 id="monthly-settings-title">固定日程提醒</h3>
      <button type="button" className="icon-button" aria-label="新增日程" disabled={task.busy} onClick={() => setEditing('new')}>
        <Icon name="plus" size={20} />
      </button>
    </div>
    {schedules.length > 0 && <ul className="monthly-settings-list">
      {schedules.map(row => {
        const category = data.categories.find(item => item.id === row.categoryId)
        return <li key={row.id}>
          <button type="button" className="monthly-settings-edit" aria-label={`编辑${row.title}`} disabled={task.busy} onClick={() => setEditing(row)}>
            <CategoryBadge category={category} className="record-icon" size={20} />
            <span className="row-copy">
              <strong>{row.title}</strong>
              <small>每月 {row.dayOfMonth} 日 · {category?.name}{row.amountFen !== undefined && ` · ${money(row.amountFen)}`}</small>
            </span>
          </button>
          <label className="monthly-settings-switch">
            <input type="checkbox" role="switch" aria-label={`启用${row.title}`} checked={row.enabled} disabled={task.busy}
              onChange={event => {
                const enabled = event.currentTarget.checked
                void task.run(async () => {
                  await repository.setMonthlyReminderEnabled(row.id, enabled)
                  if (enabled) void requestBookieNotifications(notify)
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

function MonthlyReminderEditor({ item, data, today, close, notify }: {
  item?: MonthlyReminder; data: Snapshot; today: string; close: () => void; notify: (value: string) => void
}) {
  const repository = useRepository()
  const task = useAction()
  const [title, setTitle] = useState(item?.title ?? '')
  const [day, setDay] = useState(item?.dayOfMonth ?? Number(today.slice(8)))
  const [type, setType] = useState<BillType>(item?.type ?? 'income')
  const [categoryId, setCategoryId] = useState(item?.categoryId ?? '')
  const [accountId, setAccountId] = useState(item?.accountId ?? '')
  const [amount, setAmount] = useState(item?.amountFen === undefined ? '' : inputAmount(item.amountFen))
  const [note, setNote] = useState(item?.note ?? '')
  const [confirm, setConfirm] = useState(false)
  const categories = data.categories.filter(row => row.type === type)
  const category = categories.find(row => row.id === categoryId)
    ?? (type === 'income' ? categories.find(row => row.name === '工资') : undefined) ?? categories[0]
  const accounts = data.accounts.filter(row => !row.disabled)
  const account = accounts.find(row => row.id === accountId)

  return <>
    <Sheet title={item ? '编辑日程' : '新增日程'} close={close} busy={task.busy} compact>
      <form className="sheet-form" onSubmit={event => {
        event.preventDefault()
        void task.run(async () => {
          if (!category) throw new Error('请选择分类')
          const amountFen = amount.trim() ? parseAmount(amount) : undefined
          if (amountFen === null || amountFen === 0) throw new Error('请输入大于 0 的金额')
          await repository.saveMonthlyReminder({ title, dayOfMonth: day, type, categoryId: category.id,
            accountId: account?.id, amountFen, note, enabled: item?.enabled ?? true }, item?.id)
          close()
          notify('日程已保存')
          if (item?.enabled !== false) void requestBookieNotifications(notify)
        })
      }}>
        <div className="sheet-scroll field-grid monthly-reminder-form">
          <label className="field full-field">标题<input required maxLength={32} value={title}
            onChange={event => setTitle(event.currentTarget.value)} /></label>
          <div className="full-field"><TypeSwitch value={type} onChange={next => {
            if (next === 'all' || next === type) return
            setType(next)
            setCategoryId('')
          }} /></div>
          <label className="field">每月日期<Select value={day} onChange={event => setDay(Number(event.currentTarget.value))}>
            {Array.from({ length: 31 }, (_, index) => <option key={index + 1} value={index + 1}>{index + 1} 日</option>)}
          </Select></label>
          <label className="field">分类<Select value={category?.id ?? ''} onChange={event => setCategoryId(event.currentTarget.value)}>
            {categories.map(row => <option key={row.id} value={row.id}>{row.name}</option>)}
          </Select></label>
          <label className="field">账户<Select value={account?.id ?? ''} onChange={event => setAccountId(event.currentTarget.value)}>
            <option value="">默认账户</option>
            {accounts.map(row => <option key={row.id} value={row.id}>{row.name}</option>)}
          </Select></label>
          <label className="field">金额<input inputMode="decimal" placeholder="选填" value={amount}
            onChange={event => setAmount(event.currentTarget.value)} /></label>
          <label className="field full-field">备注<input placeholder="选填" maxLength={200} value={note}
            onChange={event => setNote(event.currentTarget.value)} /></label>
          {task.error && <p className="form-error full-field" role="alert">{task.error}</p>}
        </div>
        <footer className="sheet-footer">
          {item && <button type="button" className="icon-button danger-text" aria-label="删除日程" disabled={task.busy}
            onClick={() => setConfirm(true)}><Icon name="delete" size={20} /></button>}
          <button type="submit" className="primary-button" disabled={task.busy}>{task.busy ? '保存中…' : '保存日程'}</button>
        </footer>
      </form>
    </Sheet>
    <DialogPresence>{item && confirm && <Confirm title={`删除「${item.title}」？`} description="删除后将停止这项提醒。"
      actionLabel="删除日程" close={() => setConfirm(false)} action={async () => {
        await repository.deleteMonthlyReminder(item.id)
        close()
        notify('日程已删除')
      }} />}</DialogPresence>
  </>
}
