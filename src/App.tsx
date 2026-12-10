import { App as CapApp } from '@capacitor/app'
import { Capacitor } from '@capacitor/core'
import { Icon } from './ui/icons'
import { lazy, Suspense, useEffect, useEffectEvent, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { AnimatePresence, LayoutGroup, m } from 'motion/react'
import { DialogPresence, feedbackMotion, motionEase, motionSpring, motionTime, pageMotion, pressSpring, useAnimationPreference } from './ui/animation'
import { RecordIcon } from './ui/p4'
import { localDate } from './data/format'
import { dailyReminder, dueMonthlyReminders, monthlyReminderDate } from './data/reminders'
import type { BillUndoInfo } from './data/bill-undo'
import type { Bill, Snapshot, Workspace } from './data/model'
import { repositoryForBook, workspaceRepository } from './data/repository'
import { attentionNeeded } from './data/subscriptions'
import { handleBack } from './native/back-stack'
import { BillEditor } from './pages/BillEditor'
import type { BillEditorPreset } from './pages/BillEditor'
import { Calendar } from './pages/Calendar'
import { Budgets } from './pages/Budgets'
import { Gear } from './pages/Gear'
import { Ledger } from './pages/Ledger'
import { Statements } from './pages/Statements'
import { Profile } from './pages/Profile'
import type { ProfileSection } from './pages/Profile'
import { Subscriptions } from './pages/Subscriptions'
import { errorText, useAction } from './ui/controls'
import { GlobalSearch } from './ui/GlobalSearch'
import { RepositoryContext } from './ui/RepositoryProvider'

const Statistics = lazy(() => import('./pages/Statistics'))
const destinations = [
  { id: 'ledger', label: '明细', icon: 'receipt' },
  { id: 'subscriptions', label: '订阅', icon: 'repeat' },
  { id: 'gear', label: '装备', icon: 'game' },
  { id: 'profile', label: '我的', icon: 'user' },
] as const
type LedgerSubpage = 'budgets' | 'calendar' | 'statements' | 'statistics'
type Page = typeof destinations[number]['id'] | LedgerSubpage
type EditorSelection = { bill?: Bill; date?: string; preset?: BillEditorPreset }
const exitBackWindow = 2000

export default function App() {
  const [workspace, setWorkspace] = useState<Workspace>()
  const [error, setError] = useState('')
  const startup = useRef<Promise<void>>(undefined)
  useEffect(() => {
    let active = true
    let stop: (() => void) | undefined
    startup.current ??= workspaceRepository.activateDefaultBook()
    void startup.current.then(() => {
      if (!active) return
      const live = workspaceRepository.observe(setWorkspace, cause => setError(errorText(cause)))
      stop = () => live.unsubscribe()
    }).catch(cause => { if (active) setError(errorText(cause)) })
    return () => { active = false; stop?.() }
  }, [])
  if (error) return <main className="app-shell"><div className="card load-state" role="alert"><p>{error}</p>
    <button type="button" className="secondary-button" onClick={() => location.reload()}>重新加载</button>
  </div></main>
  if (!workspace) return <p className="load-state" role="status">正在打开账本…</p>
  return <BookApp key={workspace.activeBookId} workspace={workspace} />
}

function BookApp({ workspace }: { workspace: Workspace }) {
  const book = workspace.books.find(row => row.id === workspace.activeBookId)!
  const repository = useMemo(() => repositoryForBook(book.id), [book.id])
  const [searchOpen, setSearchOpen] = useState(false)
  const [clock, setClock] = useState(() => Math.floor(Date.now() / 60_000))
  const now = useMemo(() => new Date(clock * 60_000), [clock])
  const today = localDate(now)
  const [data, setData] = useState<Snapshot>()
  const [readError, setReadError] = useState('')
  const [page, setPage] = useState<Page>('ledger')
  const [profile, setProfile] = useState<ProfileSection>()
  const [pageDirection, setPageDirection] = useState<1 | -1>(1)
  const [tabSweep, setTabSweep] = useState<{ id: number; direction: 1 | -1 }>()
  const [month, setMonth] = useState(() => localDate().slice(0, 7))
  const [profileBudgetMonth, setProfileBudgetMonth] = useState<string>()
  const [editor, setEditor] = useState<(EditorSelection & { session: number }) | null>(null)
  const editorSequence = useRef(0)
  const { reduced } = useAnimationPreference()
  const [calendarDate, setCalendarDate] = useState('')
  const [reminderJump, setReminderJump] = useState(0)
  const [toast, setToast] = useState<{ text: string; undoId?: string; failed?: boolean; exitHint?: boolean }>()
  const exitBackUntil = useRef(0)
  const [undo, setUndo] = useState<BillUndoInfo>()
  const undoTask = useAction()
  const ledgerScroll = useRef(0)
  const ready = !!data

  useLayoutEffect(() => {
    if (page === 'ledger' && ready) window.scrollTo(0, ledgerScroll.current)
  }, [page, ready])

  useEffect(() => {
    if (reduced) setTabSweep(undefined)
  }, [reduced])

  useEffect(() => {
    const live = repository.observe(setData, cause => setReadError(errorText(cause)))
    const history = repository.observeUndo(setUndo, () => setUndo(undefined))
    return () => { live.unsubscribe(); history.unsubscribe() }
  }, [repository])
  useEffect(() => {
    const update = () => setClock(Math.floor(Date.now() / 60_000))
    document.addEventListener('visibilitychange', update)
    window.addEventListener('focus', update)
    const interval = window.setInterval(update, 15_000)
    return () => {
      document.removeEventListener('visibilitychange', update)
      window.removeEventListener('focus', update)
      window.clearInterval(interval)
    }
  }, [])
  useEffect(() => {
    if (!toast) return
    const timer = window.setTimeout(() => setToast(undefined), toast.exitHint ? exitBackWindow : toast.undoId ? 6500 : 3200)
    return () => window.clearTimeout(timer)
  }, [toast])

  const reminder = useMemo(() => data && dailyReminder(data.settings.reminder, data.bills, now), [data, now])
  const reminderSettings = data?.settings.reminder
  const monthlyReminders = useMemo(() => reminderSettings ? dueMonthlyReminders(reminderSettings, now) : [], [reminderSettings, now])
  const dismissal = useAction()
  const notify = (text: string, undoId?: string, failed = false) => setToast({ text, undoId, failed })
  const undoLast = (undoId: string) => void undoTask.run(async () => {
    try {
      const kind = await repository.undoBillChange(undoId)
      setUndo(current => current?.id === undoId ? undefined : current)
      notify(kind === 'delete' ? '已恢复删除的账单' : kind === 'category' ? '已还原账单分类' : '已撤销保存')
    } catch (cause) {
      notify(errorText(cause), undefined, true)
      throw cause
    }
  })
  const notices = data?.subscriptions.filter(row => attentionNeeded(row, data.renewals, today)).length ?? 0

  function navigate(target: Page, section?: ProfileSection, reminders = false) {
    clearExitHint()
    if (page !== target || profile !== section) {
      const fromTab = destinations.findIndex(tab => tab.id === page)
      const toTab = destinations.findIndex(tab => tab.id === target)
      const fromMain = fromTab !== -1 && !profile
      const toMain = toTab !== -1 && !section
      const betweenTabs = fromMain && toMain
      const goingBack = toMain || (profile === 'import' && section === 'backup')
      const direction = betweenTabs ? (toTab > fromTab ? 1 : -1) : (goingBack ? -1 : 1)
      setPageDirection(direction)
      setTabSweep(current => betweenTabs && !reduced ? { id: (current?.id ?? 0) + 1, direction } : undefined)
    }
    if (page === 'ledger' && target !== 'ledger') ledgerScroll.current = window.scrollY
    setPage(target)
    setProfile(section)
    setProfileBudgetMonth(undefined)
    setReminderJump(value => reminders ? value + 1 : 0)
    if (target !== 'ledger') window.scrollTo(0, 0)
  }

  function clearExitHint() {
    if (!exitBackUntil.current) return
    exitBackUntil.current = 0
    setToast(current => current?.exitHint ? undefined : current)
  }

  const onNativeBack = useEffectEvent(() => {
    if (handleBack()) { clearExitHint(); return }
    if (page === 'profile' && profile) { navigate('profile', profile === 'import' ? 'backup' : undefined); return }
    if (page !== 'ledger') { navigate(page === 'budgets' && profileBudgetMonth ? 'profile' : 'ledger'); return }

    const now = performance.now()
    if (now < exitBackUntil.current) {
      clearExitHint()
      void CapApp.exitApp()
    } else {
      exitBackUntil.current = now + exitBackWindow
      setToast({ text: '再按一次退出', exitHint: true })
    }
  })
  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return
    const listener = CapApp.addListener('backButton', () => onNativeBack())
    return () => { void listener.then(handle => handle.remove()) }
  }, [])

  function openEditor(selection: EditorSelection = {}) {
    clearExitHint()
    setEditor({ ...selection, session: ++editorSequence.current })
  }

  function selectMonth(value: string) {
    if (value === month) return
    ledgerScroll.current = 0
    if (page === 'ledger') window.scrollTo(0, 0)
    setMonth(value)
  }

  function refreshBill(bill: Bill) {
    setData(current => current && { ...current, bills: [...current.bills.filter(row => row.id !== bill.id), bill] })
  }

  function saved(bill: Bill, undoId: string) {
    refreshBill(bill)
    setEditor(null)
    if (page === 'calendar' || page === 'ledger') selectMonth(bill.date.slice(0, 7))
    if (page === 'calendar') setCalendarDate(bill.date)
    notify('账单已保存', undoId)
  }

  function tab(index: number) {
    const { id, label, icon } = destinations[index]
    const active = page === id || (id === 'ledger' && !destinations.some(tab => tab.id === page))
    const hasNotices = id === 'subscriptions' && notices > 0
    return <button type="button" key={id} aria-current={active ? 'page' : undefined}
      aria-label={hasNotices ? `${label}，${notices} 项提醒` : undefined}
      onClick={() => navigate(id, undefined, hasNotices)}>
      <span className="nav-icon">
        {active && <m.span className="nav-indicator" layoutId={reduced ? undefined : 'current-nav'} transition={motionSpring} aria-hidden="true" />}
        <Icon name={icon} size={22} active={active} />
        {hasNotices && <span className="nav-notice" aria-hidden="true">{notices}</span>}
      </span><span className="nav-label">{label}</span>
    </button>
  }

  return (
    <RepositoryContext.Provider value={repository}>
      <div className="app-shell" data-page={page} data-profile-section={profile}>
        <main className="main-content" aria-busy={!data && !readError}>
          {readError ? <div className="card load-state" role="alert"><p>{readError}</p>
            <button type="button" className="secondary-button" onClick={() => location.reload()}>重新加载</button>
          </div> : !data ? <p className="load-state" role="status">正在打开账本…</p> : (
            <>
              <m.div className="page-content" key={page + (page === 'profile' ? ':' + (profile ?? '') : '')}
                {...(!reduced && pageMotion(pageDirection))}>
              {page === 'ledger' && <Ledger data={data} month={month} today={today} onMonth={selectMonth}
                search={() => { clearExitHint(); setSearchOpen(true) }} newBill={() => openEditor()} editBill={bill => openEditor({ bill })}
                reminders={monthlyReminders} recordReminder={({ id, dayOfMonth, type, categoryId, accountId, amountFen, note }) => openEditor({
                  preset: { scheduleId: id, date: monthlyReminderDate(today.slice(0, 7), dayOfMonth), type, categoryId, accountId, amountFen, note },
                })}
                shortcut={navigate} />}
              {page === 'statements' && <Statements bills={data.bills} today={today} month={month} back={() => navigate('ledger')}
                openMonth={value => { selectMonth(value); navigate('ledger') }} />}
              {page === 'calendar' && <Calendar data={data} month={month} today={today} selected={calendarDate} onSelect={setCalendarDate}
                onMonth={selectMonth} back={() => navigate('ledger')} newBill={date => openEditor({ date })} editBill={bill => openEditor({ bill })} />}
              {page === 'budgets' && <Budgets data={data} month={profileBudgetMonth ?? month}
                onMonth={profileBudgetMonth ? setProfileBudgetMonth : selectMonth} back={() => navigate('ledger')} notify={notify} />}
              {page === 'statistics' && <Suspense fallback={<p className="load-state" role="status">正在加载统计…</p>}>
                <Statistics data={data} today={today} back={() => navigate('ledger')} editBill={bill => openEditor({ bill })} />
              </Suspense>}
              {page === 'subscriptions' && <Subscriptions data={data} today={today} jump={reminderJump}
                recorded={bill => { refreshBill(bill); notify('扣款已记入账单') }} />}
              {page === 'gear' && <Gear data={data} today={today} notify={notify} />}
              {page === 'profile' && <Profile data={data} today={today} section={profile} notify={notify} navigate={value => {
                if (value === 'budgets') {
                  navigate('budgets')
                  setProfileBudgetMonth(today.slice(0, 7))
                } else navigate('profile', value)
              }} />}
              </m.div>
              {reminder && <section className="reminder-banner card" aria-label="记账提醒">
                <span className="record-icon"><Icon name="bell" size={19} /></span>
                <div className="reminder-copy">
                  <p role="status"><strong>{reminder.dueToday ? '今天还没有记账' : '昨天还没有记账'}</strong>
                    {reminder.dueToday && reminder.missedDate && <small>昨天的账单也可以补记</small>}
                  </p>
                  <div className="reminder-actions">
                    {reminder.dueToday && <button type="button" className="secondary-button"
                      onClick={() => openEditor({ date: reminder.today })}>记今天</button>}
                    {reminder.missedDate && <button type="button" className="secondary-button"
                      onClick={() => openEditor({ date: reminder.missedDate })}>补记昨天</button>}
                  </div>
                  {dismissal.error && <p className="form-error" role="alert">{dismissal.error}</p>}
                </div>
                <button type="button" className="icon-button" aria-label="关闭记账提醒" disabled={dismissal.busy}
                  onClick={() => void dismissal.run(() => repository.dismissReminder(reminder.today, reminder.dueToday, !!reminder.missedDate))}>
                  <Icon name="close" size={18} />
                </button>
              </section>}
            </>
          )}
        </main>
      </div>
      {!reduced && tabSweep && <div className="page-sweep" aria-hidden="true">
        <m.span key={tabSweep.id} initial={{ x: tabSweep.direction > 0 ? '-100%' : '100vw' }}
          animate={{ x: tabSweep.direction > 0 ? '100vw' : '-100%' }}
          transition={{ duration: .22, ease: [0.3, 0.05, 0.65, 0.98] }}
          onAnimationComplete={() => setTabSweep(current => current === tabSweep ? undefined : current)} />
      </div>}
      <LayoutGroup id={book.id}><m.nav layoutRoot className="bottom-nav" aria-label="主导航">
        {tab(0)}{tab(1)}
        <m.button type="button" className="nav-entry" disabled={!data || !!readError}
          whileTap={reduced || !data || !!readError ? undefined : { scale: .94 }} transition={pressSpring}
          onClick={() => openEditor(page === 'calendar' ? { date: calendarDate.startsWith(month) ? calendarDate : month === today.slice(0, 7) ? today : month + '-01' } : {})}>
          <RecordIcon />
          <span className="nav-entry-label">记账</span>
        </m.button>
        {tab(2)}{tab(3)}
      </m.nav></LayoutGroup>
      <DialogPresence>{data && searchOpen && <GlobalSearch data={data} close={() => setSearchOpen(false)} openBill={bill => {
        setSearchOpen(false)
        openEditor({ bill })
      }} />}</DialogPresence>
      <DialogPresence>{data && editor && <BillEditor key={editor.session} bookId={book.id} data={data} bill={editor.bill} date={editor.date ?? today}
        preset={editor.preset} close={() => setEditor(null)} saved={saved} notify={notify} />}</DialogPresence>
      <AnimatePresence>{toast && <div className="toast-anchor" key="toast">
        <m.div className="toast" {...(!reduced && feedbackMotion)}
          transition={{ duration: reduced ? 0 : motionTime.micro, ease: motionEase }}>
          {!toast.exitHint && <Icon name={toast.failed ? 'close' : 'check-circle'} size={18} active={!toast.failed} />}
          <span role={toast.failed ? 'alert' : 'status'}>{toast.text}</span>
          {toast.undoId && toast.undoId === undo?.id && <button className="toast-action" type="button" disabled={undoTask.busy} onClick={() => { if (toast.undoId) undoLast(toast.undoId) }}>撤销</button>}
        </m.div>
      </div>}</AnimatePresence>
    </RepositoryContext.Provider>
  )
}
