import { Icon, IconBadge } from './ui/icons'
import { lazy, Suspense, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { AnimatePresence, LayoutGroup, m } from 'motion/react'
import { DialogPresence, feedbackMotion, motionEase, motionSpring, motionTime, pageMotion, useAnimationPreference } from './ui/animation'
import { localDate, shiftMonth } from './data/format'
import { dailyReminder } from './data/reminders'
import type { BillUndoInfo } from './data/bill-undo'
import { emptyFilters } from './data/bill-query'
import type { Bill, Snapshot, Workspace } from './data/model'
import type { SearchBill } from './data/global-search'
import { repositoryForBook, workspaceRepository } from './data/repository'
import { attentionNeeded } from './data/subscriptions'
import { BillEditor } from './pages/BillEditor'
import { Calendar } from './pages/Calendar'
import { Budgets } from './pages/Budgets'
import { Ledger } from './pages/Ledger'
import { Profile } from './pages/Profile'
import type { ProfileSection } from './pages/Profile'
import { Subscriptions } from './pages/Subscriptions'
import { errorText, useAction } from './ui/controls'
import { GlobalSearch } from './ui/GlobalSearch'
import { BookPicker } from './ui/BookPicker'
import { RepositoryContext } from './ui/RepositoryProvider'

const Statistics = lazy(() => import('./pages/Statistics'))
const destinations = [
  { id: 'ledger', label: '账单', icon: 'receipt' },
  { id: 'statistics', label: '统计', icon: 'chart' },
  { id: 'subscriptions', label: '订阅', icon: 'repeat' },
  { id: 'profile', label: '我的', icon: 'user' },
] as const
type Page = typeof destinations[number]['id'] | 'budgets' | 'calendar'
type EditorSelection = { bill?: Bill; date?: string }

export default function App() {
  const [workspace, setWorkspace] = useState<Workspace>()
  const [error, setError] = useState('')
  const [searchSession, setSearchSession] = useState<number>()
  const searchSequence = useRef(0)
  const [result, setResult] = useState<SearchBill>()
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
  return <>
    <BookApp key={workspace.activeBookId} workspace={workspace} showSearch={() => setSearchSession(++searchSequence.current)}
      result={result} acceptResult={() => setResult(undefined)} />
    <DialogPresence>{searchSession && <GlobalSearch key={searchSession} recent={workspace.recentSearches}
      close={() => setSearchSession(undefined)} openBill={async row => {
        if (row.book.id !== workspace.activeBookId) await workspaceRepository.switchBook(row.book.id)
        setResult(row)
        setSearchSession(undefined)
      }} />}</DialogPresence>
  </>
}

function BookApp({ workspace, showSearch, result, acceptResult }: {
  workspace: Workspace; showSearch: () => void; result?: SearchBill; acceptResult: () => void
}) {
  const book = workspace.books.find(row => row.id === workspace.activeBookId)!
  const repository = useMemo(() => repositoryForBook(book.id), [book.id])
  const [bookPicker, setBookPicker] = useState(false)
  const [clock, setClock] = useState(() => Math.floor(Date.now() / 60_000))
  const now = useMemo(() => new Date(clock * 60_000), [clock])
  const today = localDate(now)
  const [data, setData] = useState<Snapshot>()
  const [readError, setReadError] = useState('')
  const [page, setPage] = useState<Page>('ledger')
  const [profile, setProfile] = useState<ProfileSection>()
  const [month, setMonth] = useState(() => localDate().slice(0, 7))
  const statsPeriod = data?.settings.home.statsPeriod
  const statsMonthDefault = statsPeriod === 'previous' ? shiftMonth(today.slice(0, 7), -1) : today.slice(0, 7)
  const [statsMonth, setStatsMonth] = useState<{ period?: typeof statsPeriod; month: string }>()
  const reportMonth = statsMonth?.period === statsPeriod ? statsMonth?.month ?? statsMonthDefault : statsMonthDefault
  const [editor, setEditor] = useState<(EditorSelection & { session: number }) | null>(null)
  const editorSequence = useRef(0)
  const { reduced } = useAnimationPreference()
  const [calendarDate, setCalendarDate] = useState('')
  const [reminderJump, setReminderJump] = useState(0)
  const [toast, setToast] = useState<{ text: string; undoId?: string; failed: boolean }>()
  const [undo, setUndo] = useState<BillUndoInfo>()
  const undoTask = useAction()
  const [filters, setFilters] = useState(emptyFilters)
  const [filtersExpanded, setFiltersExpanded] = useState(false)
  const ledgerScroll = useRef(0)
  const ready = !!data

  useEffect(() => {
    if (!ready || result?.book.id !== book.id) return
    setEditor({ bill: result.bill, session: ++editorSequence.current })
    acceptResult()
  }, [acceptResult, book.id, ready, result])

  useLayoutEffect(() => {
    if (page === 'ledger' && ready) window.scrollTo(0, ledgerScroll.current)
  }, [page, ready])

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
    const timer = window.setTimeout(() => setToast(undefined), toast.undoId ? 6500 : 3200)
    return () => window.clearTimeout(timer)
  }, [toast])

  const reminder = useMemo(() => data && dailyReminder(data.settings.reminder, data.bills, now), [data, now])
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
  const undoControl = { id: undo?.id, busy: undoTask.busy, action: undoLast, error: undoTask.error }
  const notices = data?.subscriptions.filter(row => attentionNeeded(row, data.renewals, today)).length ?? 0

  function navigate(target: Page, section?: ProfileSection, reminders = false) {
    if (page === 'ledger' && target !== 'ledger') ledgerScroll.current = window.scrollY
    setPage(target)
    setProfile(section)
    setReminderJump(value => reminders ? value + 1 : 0)
    if (target !== 'ledger') window.scrollTo(0, 0)
  }

  function openEditor(selection: EditorSelection = {}) {
    setEditor({ ...selection, session: ++editorSequence.current })
  }

  function refreshBill(bill: Bill) {
    setData(current => current && { ...current, bills: [...current.bills.filter(row => row.id !== bill.id), bill] })
  }

  function saved(bill: Bill, keepOpen: boolean, undoId: string) {
    refreshBill(bill)
    if (!keepOpen) setEditor(null)
    if (page === 'calendar' || page === 'ledger') setMonth(bill.date.slice(0, 7))
    if (page === 'calendar') setCalendarDate(bill.date)
    if (!keepOpen) notify('账单已保存', undoId)
  }

  function tab(index: number) {
    const { id, label, icon } = destinations[index]
    const active = page === id || (id === 'ledger' && (page === 'budgets' || page === 'calendar'))
    return <button type="button" key={id} aria-current={active ? 'page' : undefined} onClick={() => navigate(id)}>
      <span className="nav-icon">
        {active && <m.span className="nav-indicator" layoutId={reduced ? undefined : 'current-nav'} transition={motionSpring} aria-hidden="true" />}
        <Icon name={icon} size={22} active={active} />
      </span><span>{label}</span>
    </button>
  }

  return (
    <RepositoryContext.Provider value={repository}>
      <div className="app-shell">
        <div className="brand">
          <span className="brand-wordmark"><span className="brand-icon"><Icon name="book" size={17} /></span>Bookie</span>
          <div className="brand-actions"><button className="book-switcher secondary-button" type="button" aria-label={'切换账本，当前 ' + book.name} onClick={() => setBookPicker(true)}>
            <IconBadge appearance={book} fallback="book" className="book-glyph" size={17} /><span>{book.name}</span><Icon name="caret-down" size={16} />
          </button>
          <button type="button" className="icon-button global-search-button" aria-label="搜索所有账本" onClick={showSearch}><Icon name="search" size={21} /></button></div>
        </div>
        <main className="main-content" aria-busy={!data && !readError}>
          {readError ? <div className="card load-state" role="alert"><p>{readError}</p>
            <button type="button" className="secondary-button" onClick={() => location.reload()}>重新加载</button>
          </div> : !data ? <p className="load-state" role="status">正在打开账本…</p> : (
            <>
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
              <m.div className="page-content" key={page + (page === 'profile' ? ':' + (profile ?? '') : '')}
                {...(!reduced && pageMotion)} transition={{ duration: reduced ? 0 : motionTime.page, ease: motionEase }}>
              {page === 'ledger' && <Ledger data={data} month={month} today={today} onMonth={setMonth} noticeCount={notices}
                filters={filters} setFilters={setFilters} expanded={filtersExpanded} setExpanded={setFiltersExpanded}
                notify={notify} undo={undoControl}
                newBill={() => openEditor()} editBill={bill => openEditor({ bill })}
                shortcut={target => target === 'accounts' || target === 'assets' ? navigate('profile', target) : navigate(target, undefined, target === 'subscriptions' && !!notices)} />}
              {page === 'calendar' && <Calendar data={data} month={month} today={today} selected={calendarDate} onSelect={setCalendarDate}
                onMonth={setMonth} back={() => navigate('ledger')} newBill={date => openEditor({ date })} editBill={bill => openEditor({ bill })} />}
              {page === 'budgets' && <Budgets data={data} month={month} onMonth={setMonth} back={() => navigate('ledger')} notify={notify} />}
              {page === 'statistics' && <Suspense fallback={<p className="load-state" role="status">正在加载统计…</p>}>
                <Statistics data={data} month={reportMonth} today={today} onMonth={value => setStatsMonth({ period: statsPeriod, month: value })} />
              </Suspense>}
              {page === 'subscriptions' && <Subscriptions data={data} today={today} jump={reminderJump}
                recorded={bill => { refreshBill(bill); notify('扣款已记入账单') }} />}
              {page === 'profile' && <Profile data={data} workspace={workspace} bookName={book.name} section={profile} navigate={value => value === 'budgets' || value === 'calendar' ? navigate(value) : navigate('profile', value)} notify={notify} />}
              </m.div>
            </>
          )}
        </main>
      </div>
      <LayoutGroup id={book.id}><m.nav layoutRoot className="bottom-nav" aria-label="主导航">
        {tab(0)}{tab(1)}
        <button type="button" className="nav-entry" disabled={!data || !!readError} onClick={() => openEditor(page === 'calendar' ? { date: calendarDate.startsWith(month) ? calendarDate : month === today.slice(0, 7) ? today : month + '-01' } : {})}>
          <span className="add-icon"><Icon name="plus" size={26} /></span><span>记账</span>
        </button>
        {tab(2)}{tab(3)}
      </m.nav></LayoutGroup>
      <DialogPresence>{data && editor && <BillEditor key={editor.session} data={data} bookName={book.name} bill={editor.bill} date={editor.date ?? today}
        close={() => setEditor(null)} saved={saved} notify={notify} undo={undoControl} />}</DialogPresence>
      <DialogPresence>{bookPicker && <BookPicker key="books" workspace={workspace} close={() => setBookPicker(false)} />}</DialogPresence>
      <AnimatePresence>{toast && <div className="toast-anchor" key="toast">
        <m.div className="toast" {...(!reduced && feedbackMotion)}
          transition={{ duration: reduced ? 0 : motionTime.micro, ease: motionEase }}>
          <Icon name={toast.failed ? 'close' : 'check-circle'} size={18} active={!toast.failed} />
          <span role={toast.failed ? 'alert' : 'status'}>{toast.text}</span>
          {toast.undoId && toast.undoId === undo?.id && <button className="toast-action" type="button" disabled={undoTask.busy} onClick={() => { if (toast.undoId) undoLast(toast.undoId) }}>撤销</button>}
        </m.div>
      </div>}</AnimatePresence>
    </RepositoryContext.Provider>
  )
}
