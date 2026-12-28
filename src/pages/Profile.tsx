import { EmptyArt } from '../ui/EmptyArt'
import { DateField } from '../ui/DatePicker'
import { ExchangeRates } from '../ui/ExchangeRates'
import { Wordmark } from '../ui/Startup'
import television from '../assets/zenpa-tv.webp'
import { Capacitor } from '@capacitor/core'
import { hapticsEnabled, setHapticsEnabled, setSoundEnabled, soundEnabled } from '../native/feedback'
import { lazy, startTransition, useEffect, useMemo, useRef, useState } from 'react'
import type { ChangeEvent, CSSProperties } from 'react'
import type { readZip } from '../data/archive'
import { createCsv } from '../data/backup'
import { budgetPace, budgetsForMonth, budgetUsage, monthlySpending } from '../data/budgets'
import { compareReminders, defaultMonthlyTime, nextReminderDate, validReminderTime } from '../data/reminders'
import { compactMoney, localDate, shortDate } from '../data/format'
import { imageRepository } from '../data/repository'
import { APP_VERSION } from '../data/model'
import type { Bill, BookData, MonthlyReminder } from '../data/model'
import { exportBinaryFile, exportTextFile } from '../native/file-export'
import { notificationsEnabled, notificationPermissionEvent, requestZenpaNotifications } from '../native/notifications'
import { setSkipStartup, usePrivacyMode, useSkipStartup } from '../native/preferences'
import { checkForUpdate, type ReleaseUpdate } from '../native/update'
import { DialogPresence, useAnimationPreference } from '../ui/animation'
import { useRepository } from '../ui/RepositoryProvider'
import { Confirm, Sheet, SubHeader, useAction } from '../ui/controls'
import { CategoryBadge, Icon, RecordIcon } from '../ui/icons'
import { P4HeroTitle } from '../ui/p4'
import { BudgetUsage } from '../ui/BudgetUsage'
import { useBillsInRange } from '../ui/use-bills'

const MonthlyReminderEditor = lazy(() => import('../ui/MonthlyReminderEditor').then(module => ({ default: module.MonthlyReminderEditor })))
const Categories = lazy(() => import('./Categories').then(module => ({ default: module.Categories })))
const Templates = lazy(() => import('./Templates').then(module => ({ default: module.Templates })))
const CsvImport = lazy(() => import('./CsvImport').then(module => ({ default: module.CsvImport })))
const Tips = lazy(() => import('./Tips').then(module => ({ default: module.Tips })))

export type ProfileSection = 'categories' | 'backup' | 'settings' | 'reminders' | 'tips' | 'about' | 'templates' | 'import'
const sectionGroups = [
  { label: '账本管理', entries: [
    { id: 'categories', name: '分类管理', icon: 'categories' },
    { id: 'templates', name: '记账模板', icon: 'bookmark' },
    { id: 'reminders', name: '记账提醒', icon: 'bell' },
    { id: 'backup', name: '数据管理', icon: 'database' },
  ] },
  { label: '应用', entries: [
    { id: 'tips', name: '使用技巧', icon: 'book' },
    { id: 'settings', name: '设置', icon: 'settings' },
    { id: 'about', name: '关于钱波', icon: 'info' },
  ] },
] as const
const profileCount = new Intl.NumberFormat('zh-CN')

export function Profile({ data, currentMonthBills, today, section, navigate, notify, openMonth, onRecord, availableUpdate, onOpenUpdate }: {
  data: BookData; currentMonthBills?: Bill[]; today: string; section?: ProfileSection; navigate: (value?: ProfileSection | 'budgets') => void
  notify: (value: string, undoId?: string, failed?: boolean) => void; openMonth: (month: string) => void; onRecord?: () => void
  availableUpdate?: ReleaseUpdate; onOpenUpdate?: (update: ReleaseUpdate) => void
}) {
  if (section === 'categories') return <Categories data={data} back={() => navigate()} notify={notify} />
  if (section === 'templates') return <Templates data={data} back={() => navigate()} notify={notify} />
  if (section === 'backup') return <Backup data={data} back={() => navigate()} notify={notify} importCsv={() => navigate('import')} />
  if (section === 'import') return <CsvImport data={data} back={() => navigate('backup')} openMonth={openMonth} notify={notify} />
  if (section === 'tips') return <Tips back={() => navigate()} backLabel="我的" onRecord={onRecord} />
  if (section === 'about') return <About back={() => navigate()} notify={notify} availableUpdate={availableUpdate} onOpenUpdate={onOpenUpdate} />
  if (section === 'reminders') return <Reminders data={data} today={today} back={() => navigate()} notify={notify} />
  if (section === 'settings') return <Settings data={data} back={() => navigate()} notify={notify} />

  const reminder = data.settings.reminder
  const enabledCount = Number(!!reminder.enabledSince) + (reminder.schedules ?? []).filter(row => row.enabled).length
  const totals = [
    { label: '记账天数', value: data.dayStats.length, unit: '天' },
    { label: '累计笔数', value: data.billCount, unit: '笔' },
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
      <MonthlyBudget data={data} currentMonthBills={currentMonthBills} today={today} open={() => navigate('budgets')} />
      {sectionGroups.map(({ label, entries }) => (
        <section className="card profile-links" key={label} aria-label={label}>
          {entries.map(({ id, name, icon }) => <button className="record-row profile-entry" key={id}
            type="button" onClick={() => navigate(id)}>
            <span className="record-icon"><Icon name={icon} /></span>
            <span className="row-copy"><strong>{name}</strong></span>
            {id === 'reminders' && enabledCount > 0 && <small className="reminder-count">{enabledCount} 项开启</small>}
            {id === 'about' && availableUpdate && <small className="reminder-count">有新版本</small>}
            <Icon name="caret-right" size={16} className="row-chevron" />
          </button>)}
        </section>
      ))}
    </div>
  )
}

function MonthlyBudget({ data, currentMonthBills, today, open }: { data: BookData; currentMonthBills?: Bill[]; today: string; open: () => void }) {
  const privacy = usePrivacyMode()
  const month = today.slice(0, 7)
  const budgets = budgetsForMonth(data.budgets, month)
  const budget = budgets.find(row => !row.categoryId)
  const monthBills = useBillsInRange(month + '-01', month + '-31', !!budget && !currentMonthBills, currentMonthBills)
  if (!budget) return <button type="button" className="card record-row profile-entry profile-budget-entry" onClick={open}>
    <span className="record-icon"><Icon name="gauge" /></span>
    <span className="row-copy"><strong>{budgets.length ? '本月分类预算 · ' + budgets.length + ' 项' : '设置本月预算'}</strong></span>
    <Icon name="caret-right" size={17} className="row-chevron" />
  </button>

  const usage = budgetUsage(budget, monthlySpending(monthBills, month), budgetPace(today).percent)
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

function Backup({ data, back, notify, importCsv }: { data: BookData; back: () => void; notify: (value: string) => void; importCsv: () => void }) {
  const repository = useRepository()
  const [restore, setRestore] = useState<Awaited<ReturnType<typeof readZip>> | null>(null)
  const [clearConfirm, setClearConfirm] = useState(false)
  const [operation, setOperation] = useState('')
  const fileInput = useRef<HTMLInputElement>(null)
  const task = useAction()
  const isNative = Capacitor.isNativePlatform()

  const [storage, setStorage] = useState({ bytes: 0, count: 0 })
  useEffect(() => {
    let active = true
    void imageRepository.stats().then(stats => { if (active) setStorage(stats) })
    return () => { active = false }
  }, [data])
  const dataBytes = useMemo(
    () => data.billCount * 220 + data.gear.length * 320 + data.subscriptions.length * 380 + data.renewals.length * 140 + 8192,
    [data.billCount, data.gear.length, data.subscriptions.length, data.renewals.length],
  )
  const storageMb = (storage.bytes + dataBytes) / (1024 * 1024)

  function pick(event: ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0]
    event.currentTarget.value = ''
    if (!file) return
    void task.run(async () => {
      setOperation('正在检查备份文件…')
      const { readZip } = await import('../data/archive')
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
            const { createZip } = await import('../data/archive')
            const message = await exportBinaryFile(
              `钱波-备份-${localDate()}.zip`,
              await createZip(await repository.backupFiles()),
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
          <span className="row-copy"><strong>导入账单</strong><small>从 CSV、TSV 表格批量导入</small></span>
          <Icon name="caret-right" size={16} className="row-chevron" />
        </button>
      </section>
      <section className="card settings-card settings-group backup-storage">
        <div className="version-row">
          <span>本地数据占用</span>
          <span>{data.billCount} 笔 · {storage.count} 图 · {storageMb < 0.1 ? '< 0.1' : storageMb.toFixed(1)} MB</span>
        </div>
      </section>
      {task.busy && <p className="quiet-row" role="status">{operation}</p>}
      {task.error && <p className="form-error" role="alert">{task.error}</p>}
      <section className="backup-danger">
        <button type="button" className="secondary-button danger-text backup-clear-button" disabled={task.busy}
          onClick={() => setClearConfirm(true)}>
          <Icon name="delete" size={17} />清空全部记录
        </button>
      </section>
      <DialogPresence>{restore && <Confirm key="restore" title="覆盖并恢复本地数据？"
        description={<span className="restore-compare">
          <span>当前账单 <b>{data.billCount} 笔</b></span>
          <span>备份账单 <b>{restore.data.bills.length} 笔</b></span>
          <span>备份时间 <b>{new Date(restore.exportedAt).toLocaleString('zh-CN')}</b></span>
          <strong>恢复后将替换此设备上的全部账本数据。</strong>
        </span>}
        actionLabel="覆盖并恢复" close={() => setRestore(null)}
        action={async () => { await repository.restoreBackup(restore.data, restore.images); notify('账本已恢复') }} />}</DialogPresence>
      <DialogPresence>{clearConfirm && <Confirm key="clear-book" title="清空全部记录？"
        description={`将删除 ${data.billCount} 笔账单、契约、装备、预算、模板和关联图片。保留分类、提醒和其他设置。`}
        actionLabel="清空全部记录" close={() => setClearConfirm(false)}
        action={async () => { await repository.clearBookData(); notify('全部记录已清空') }} />}</DialogPresence>
    </>
  )
}

const authorLinks = [
  { name: 'B 站', icon: 'brand-bilibili', url: 'https://space.bilibili.com/34633617' },
  { name: 'GitHub', icon: 'brand-github', url: 'https://github.com/onemuke' },
  { name: 'X', icon: 'brand-x', url: 'https://x.com/OneMuke923' },
]

function About({ back, notify, availableUpdate, onOpenUpdate }: {
  back: () => void
  notify: (value: string, undoId?: string, failed?: boolean) => void
  availableUpdate?: ReleaseUpdate
  onOpenUpdate?: (update: ReleaseUpdate) => void
}) {
  const [checking, setChecking] = useState(false)
  const [notices, setNotices] = useState('')

  async function openNotices() {
    try {
      const response = await fetch('./NOTICES.txt')
      const text = await response.text()
      if (!response.ok || !text.startsWith('## ')) throw new Error()
      setNotices(text)
    } catch {
      notify('暂时无法读取许可声明', undefined, true)
    }
  }

  async function handleCheck() {
    if (availableUpdate && onOpenUpdate) {
      onOpenUpdate(availableUpdate)
      return
    }
    if (checking) return
    setChecking(true)
    try {
      const result = await checkForUpdate()
      if (result.status === 'available') {
        onOpenUpdate?.(result.update)
      } else if (result.status === 'latest') {
        notify('已是最新版本')
      } else {
        notify('暂时无法检查更新，请稍后重试', undefined, true)
      }
    } finally {
      setChecking(false)
    }
  }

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
      <button type="button"
        className={availableUpdate ? 'primary-button about-update-button' : 'secondary-button about-update-button'}
        disabled={checking} onClick={() => void handleCheck()}>
        {checking ? '检查中…' : availableUpdate ? `发现新版本 v${availableUpdate.version}` : '检查更新'}
      </button>
      <button className="about-notices" type="button" onClick={() => void openNotices()}>开源许可</button>
      <footer className="about-author">
        <span>Made by <strong>ONEMuke</strong></span>
        <nav aria-label="作者主页">
          {authorLinks.map(({ name, icon, url }) => (
            <a key={name} href={url} target="_blank" rel="noopener noreferrer" aria-label={`ONEMuke 的 ${name} 主页`}>
              <RecordIcon name={icon} size={40} />
            </a>
          ))}
        </nav>
      </footer>
    </section>
    <DialogPresence>{notices && <Sheet title="开源许可" close={() => setNotices('')}>
      <div className="sheet-scroll license-list">
        {notices.trim().slice(3).split('\n## ').map(section => {
          const end = section.indexOf('\n')
          const title = section.slice(0, end)
          return <details key={title}>
            <summary>{title}</summary>
            <pre>{section.slice(end).trim()}</pre>
          </details>
        })}
      </div>
    </Sheet>}</DialogPresence>
  </>
}

function Settings({ data, back, notify }: { data: BookData; back: () => void; notify: (value: string) => void }) {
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
          <span><strong>推荐历史备注</strong><small>填写备注时，推荐同分类用过的内容</small></span>
          <input type="checkbox" role="switch" checked={data.settings.suggestionsEnabled} disabled={task.busy}
            onChange={event => {
              const enabled = event.currentTarget.checked
              void task.run(() => repository.saveSuggestionsEnabled(enabled))
            }} />
        </label>
        <button className="setting-toggle" type="button" onClick={() => setFxOpen(true)}>
          <span><strong>外币汇率</strong><small>用于外币契约的人民币折算</small></span><Icon name="caret-right" size={17} />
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
      <DialogPresence>{fxOpen && <ExchangeRates subscriptions={data.subscriptions} close={() => setFxOpen(false)} notify={notify} />}</DialogPresence>
    </>
  )
}

function Reminders({ data, today, back, notify }: { data: BookData; today: string; back: () => void; notify: (value: string) => void }) {
  const [allowed, setAllowed] = useState<boolean>()
  const repository = useRepository()
  const task = useAction()
  const reminder = data.settings.reminder
  const isNative = Capacitor.isNativePlatform()

  useEffect(() => {
    if (!isNative) return
    const refresh = () => {
      if (!document.hidden) void notificationsEnabled().then(setAllowed).catch(() => setAllowed(undefined))
    }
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
      {reminder.enabledSince !== null && <div className="setting-toggle reminder-time"><strong>提醒时间</strong>
        <DateField mode="time" title="提醒时间" value={reminder.time} disabled={task.busy} onChange={time => {
          if (validReminderTime(time)) void task.run(() => repository.saveReminder({ time }))
        }} />
      </div>}
    </section>
    <MonthlyReminders data={data} today={today} notify={notify} />
  </>
}

function MonthlyReminders({ data, today, notify }: { data: BookData; today: string; notify: (value: string) => void }) {
  const repository = useRepository()
  const task = useAction()
  const [editing, setEditing] = useState<'new' | MonthlyReminder | null>(null)
  const openEditor = (row: 'new' | MonthlyReminder) => startTransition(() => setEditing(row))
  const privacy = usePrivacyMode()
  const schedules = [...(data.settings.reminder.schedules ?? [])].sort(compareReminders)

  return <section className="card settings-card settings-group monthly-settings" aria-labelledby="monthly-settings-title">
    <div className="section-heading">
      <h2 className="manage-label" id="monthly-settings-title">固定收支提醒</h2>
      {schedules.length > 0 && <button type="button" className="icon-button" aria-label="新增固定收支提醒" disabled={task.busy} onClick={() => openEditor('new')}>
        <Icon name="plus" size={20} />
      </button>}
    </div>
    {!schedules.length && <button className="setting-toggle" type="button" onClick={() => openEditor('new')}>
      <span className="empty-inline"><EmptyArt art="reminder" size={46} />添加提醒</span><Icon name="plus" size={16} />
    </button>}
    {schedules.length > 0 && <ul className="monthly-settings-list">
      {schedules.map(row => {
        const category = data.categories.find(item => item.id === row.categoryId)
        const next = nextReminderDate(row, today)
        const showDate = row.enabled && (Number(next.slice(8)) !== row.dayOfMonth || (row.startMonth && row.startMonth > today.slice(0, 7)))
        return <li key={row.id}>
          <button type="button" className="monthly-settings-edit" aria-label={`编辑${row.title}`} disabled={task.busy} onClick={() => openEditor(row)}>
            <CategoryBadge category={category} className="record-icon" size={20} />
            <span className="row-copy">
              <strong>{row.title}</strong>
              <small>{row.type === 'income' ? '收入' : '支出'}{row.amountFen !== undefined &&
                ' ' + (row.type === 'income' ? '+' : '−') + (privacy ? '••••' : compactMoney(row.amountFen))}
                {' · 每月 '}{row.dayOfMonth} 日 {row.time ?? defaultMonthlyTime}</small>
              {showDate && <small>下次 {next.slice(0, 4) !== today.slice(0, 4) && next.slice(0, 4) + '年'}{shortDate(next)}</small>}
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
