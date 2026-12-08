import { lazy, Suspense, useRef, useState } from 'react'
import type { ChangeEvent } from 'react'
import { categoryIconFallback, resolveIcon } from '../data/icon-catalog'
import type { IconColor } from '../data/icon-catalog'
import { createBackup, createCsv, readBackup } from '../data/backup'
import { homeModuleLabels } from '../data/home-preferences'
import type { HomePreferences } from '../data/home-preferences'
import { validReminderTime } from '../data/reminders'
import { localDate } from '../data/format'
import { workspaceRepository } from '../data/repository'
import { APP_VERSION } from '../data/model'
import type { BillType, Category, Snapshot, Workspace, WorkspaceBackup } from '../data/model'
import { DialogPresence, useAnimationPreference } from '../ui/animation'
import { useRepository } from '../ui/RepositoryProvider'
import { Confirm, PageHeader, Select, Sheet, SubHeader, TypeSwitch, useAction } from '../ui/controls'
import { Accounts } from './Accounts'
import { Templates } from './Templates'
import { Tags } from './Presets'
import { CsvImport } from './CsvImport'
import { AppearancePicker, CategoryBadge, Icon } from '../ui/icons'

const Assets = lazy(() => import('./Assets'))

export type ProfileSection = 'accounts' | 'categories' | 'backup' | 'settings' | 'tags' | 'templates' | 'assets' | 'import'
const hiddenShortcuts = [
  { id: 'budgets', name: '预算', icon: 'gauge' },
  { id: 'calendar', name: '记账日历', icon: 'calendar' },
] as const
const sections = [
  { id: 'accounts', name: '账户管理', icon: 'wallet' },
  { id: 'assets', name: '资产与负债', icon: 'bank' },
  { id: 'categories', name: '分类管理', icon: 'categories' },
  { id: 'tags', name: '标签管理', icon: 'tag' },
  { id: 'templates', name: '记账模板', icon: 'bookmark' },
  { id: 'backup', name: '数据备份', icon: 'database' },
  { id: 'settings', name: '设置', icon: 'settings' },
] as const

export function Profile({ data, workspace, bookName, section, navigate, notify }: {
  data: Snapshot; workspace: Workspace; bookName: string; section?: ProfileSection; navigate: (value?: ProfileSection | 'budgets' | 'calendar') => void; notify: (value: string) => void
}) {
  if (section === 'accounts') return <Accounts data={data} back={() => navigate()} notify={notify} />
  if (section === 'assets') return <Suspense fallback={<p className="load-state" role="status">正在加载资产…</p>}>
    <Assets data={data} back={() => navigate()} />
  </Suspense>
  if (section === 'categories') return <Categories data={data} back={() => navigate()} notify={notify} />
  if (section === 'tags') return <Tags data={data} back={() => navigate()} notify={notify} />
  if (section === 'templates') return <Templates data={data} bookName={bookName} back={() => navigate()} notify={notify} />
  if (section === 'backup') return <Backup back={() => navigate()} notify={notify} importCsv={() => navigate('import')} />
  if (section === 'import') return <CsvImport data={data} back={() => navigate('backup')} notify={notify} />
  if (section === 'settings') return <Settings data={data} workspace={workspace} back={() => navigate()} notify={notify} />

  return (
    <>
      <PageHeader title="我的" />
      <section className="card profile-menu">
        {(data.settings.home.hidden.includes('shortcuts') ? [...sections, ...hiddenShortcuts] : sections).map(({ id, name, icon }) => <button className="record-row" key={id}
          type="button" onClick={() => navigate(id)}>
          <span className="record-icon"><Icon name={icon} /></span>
          <span className="row-copy"><strong>{name}</strong></span>
          <Icon name="caret-right" size={16} className="row-chevron" />
        </button>)}
      </section>
    </>
  )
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
          <span className="row-copy"><strong>下载 JSON 备份</strong><small>全部账本及其关联数据</small></span>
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
          <span className="row-copy"><strong>导出账单 CSV</strong><small>当前账本全部月份的账单</small></span>
        </button>
        <button type="button" className="record-row" disabled={task.busy} onClick={importCsv}>
          <span className="record-icon"><Icon name="upload" size={20} /></span>
          <span className="row-copy"><strong>导入账单 CSV</strong><small>匹配字段并预览历史账单</small></span>
          <Icon name="caret-right" size={16} className="row-chevron" />
        </button>
      </section>
      {task.busy && <p className="quiet-row" role="status">{operation}</p>}
      {task.error && <p className="form-error" role="alert">{task.error}</p>}
      <DialogPresence>{restore && <Confirm key="restore" title="覆盖并恢复账本？"
        description={'当前设备上的所有账本及其关联数据将被替换。备份包含 ' + restore.books.length + ' 个账本、'
          + restore.books.reduce((sum, book) => sum + book.data.bills.length, 0) + ' 笔账单。'}
        actionLabel="覆盖并恢复" close={() => setRestore(null)}
        action={async () => { await workspaceRepository.restoreWorkspace(restore); notify('账本已恢复') }} />}</DialogPresence>
    </>
  )
}

function Settings({ data, workspace, back, notify }: { data: Snapshot; workspace: Workspace; back: () => void; notify: (value: string) => void }) {
  const repository = useRepository()
  const task = useAction()
  const motion = useAnimationPreference()
  const reminder = data.settings.reminder
  const home = data.settings.home
  const saveHome = (changes: Partial<HomePreferences>) => void task.run(() => repository.saveHome(changes))
  function moveHome(index: number, step: number) {
    const order = [...home.order]
    const target = index + step
    if (target < 0 || target >= order.length) return
    const [item] = order.splice(index, 1)
    order.splice(target, 0, item)
    saveHome({ order })
  }
  return (
    <>
      <SubHeader title="设置" back={back} />
      {task.error && <p className="form-error" role="alert">{task.error}</p>}
      <section className="card settings-card" aria-label="首页设置">
        <h2 className="settings-title">首页</h2>
        <label className="field">启动时打开的账本<Select value={workspace.defaultBookId ?? ''} disabled={task.busy}
          onChange={event => {
            const id = event.currentTarget.value
            void task.run(() => workspaceRepository.setDefaultBook(id || undefined))
          }}>
          <option value="">上次使用的账本</option>{workspace.books.map(book => <option key={book.id} value={book.id}>{book.name}</option>)}
        </Select></label>
        <label className="field">默认统计月份<Select value={home.statsPeriod} disabled={task.busy}
          onChange={event => saveHome({ statsPeriod: event.currentTarget.value === 'previous' ? 'previous' : 'current' })}>
          <option value="current">本月</option><option value="previous">上月</option>
        </Select></label>
        <div role="group" aria-label="首页模块" className="home-module-settings">
          {home.order.map((module, index) => {
            const label = homeModuleLabels[module]
            const visible = !home.hidden.includes(module)
            return <div key={module} className="home-module-setting">
              <label><input type="checkbox" role="switch" checked={visible} disabled={task.busy}
                aria-label={'显示' + label} onChange={event => saveHome({
                  hidden: event.currentTarget.checked ? home.hidden.filter(value => value !== module) : [...home.hidden, module],
                })} />{label}</label>
              <button type="button" className="icon-button" disabled={task.busy || index === 0}
                aria-label={'上移' + label} onClick={() => moveHome(index, -1)}><Icon name="arrow-up" size={17} /></button>
              <button type="button" className="icon-button" disabled={task.busy || index === home.order.length - 1}
                aria-label={'下移' + label} onClick={() => moveHome(index, 1)}><Icon name="caret-down" size={17} /></button>
            </div>
          })}
        </div>
        <label className="setting-toggle">
          <span><strong>隐藏首页金额</strong></span>
          <input type="checkbox" role="switch" aria-label="隐藏首页金额" checked={home.maskAmounts} disabled={task.busy}
            onChange={event => saveHome({ maskAmounts: event.currentTarget.checked })} />
        </label>
      </section>
      <section className="card settings-card">
        <label className="field">默认记账账户<Select value={data.settings.defaultAccountId} disabled={task.busy}
          onChange={event => {
            const accountId = event.currentTarget.value
            void task.run(async () => { await repository.saveDefaultAccount(accountId); notify('默认账户已更新') })
          }}>
          {data.accounts.filter(row => !row.disabled).map(row => <option key={row.id} value={row.id}>{row.name}</option>)}
        </Select>{data.settings.suggestionsEnabled && <small className="field-hint">首次记账使用默认账户</small>}</label>
        <label className="setting-toggle">
          <span><strong>历史记账推荐</strong><small>匹配历史备注，优先使用常用分类和最近账户</small></span>
          <input type="checkbox" role="switch" aria-label="历史记账推荐" checked={data.settings.suggestionsEnabled} disabled={task.busy}
            onChange={event => {
              const enabled = event.currentTarget.checked
              void task.run(() => repository.saveSuggestionsEnabled(enabled))
            }} />
        </label>
        <label className="setting-toggle">
          <span><strong>每日记账提醒</strong><small>打开 Bookie 时检查今日和昨天的记账情况</small></span>
          <input type="checkbox" role="switch" aria-label="每日记账提醒" checked={reminder.enabledSince !== null} disabled={task.busy}
            onChange={event => {
              const enabled = event.currentTarget.checked
              void task.run(() => repository.saveReminder({ enabled }))
            }} />
        </label>
        {reminder.enabledSince !== null && <label className="field reminder-time">提醒时间
          <input type="time" value={reminder.time} disabled={task.busy} onChange={event => {
            const time = event.currentTarget.value
            if (validReminderTime(time)) void task.run(() => repository.saveReminder({ time }))
          }} />
        </label>}
        <label className="setting-toggle">
          <span><strong>减少动态效果</strong>{motion.systemReduced && <small>跟随系统设置</small>}</span>
          <input type="checkbox" role="switch" checked={motion.reduced} disabled={motion.systemReduced}
            aria-label="减少动态效果" onChange={event => motion.setReduced(event.currentTarget.checked)} />
        </label>
        <div className="version-row"><span>应用版本</span><span>{APP_VERSION}</span></div>
      </section>
    </>
  )
}
