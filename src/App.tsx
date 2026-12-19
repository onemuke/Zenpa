import { App as CapApp } from '@capacitor/app'
import { Capacitor } from '@capacitor/core'
import { LocalNotifications } from '@capacitor/local-notifications'
import { FeatureIcon, Icon } from './ui/icons'
import { type CSSProperties, lazy, memo, startTransition, Suspense, useCallback, useEffect, useEffectEvent, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { AnimatePresence, m } from 'motion/react'
import { DialogPresence, feedbackMotion, motionEase, motionTime, pageMotion, pressSpring, useAnimationPreference } from './ui/animation'
import { RecordIcon, Spark } from './ui/p4'
import ledgerSticker from './assets/nav/ledger.svg'
import subscriptionSticker from './assets/nav/subscriptions.svg'
import gearSticker from './assets/nav/gear.svg'
import profileSticker from './assets/nav/profile.svg'
import { localDate } from './data/format'
import { entryFrom, entryTemplates, usableTemplate } from './data/quick-entry'
import { dailyReminder, dueMonthlyReminders, type DueReminder } from './data/reminders'
import type { BillUndoInfo } from './data/bill-undo'
import type { Bill, Snapshot, Template, Workspace } from './data/model'
import { repositoryForBook, workspaceRepository } from './data/repository'
import { attentionNeeded } from './data/subscriptions'
import { handleBack } from './native/back-stack'
import { writeAutoBackup } from './native/auto-backup'
import { triggerFeedback } from './native/feedback'
import { monthWidget, syncMonthWidget, type LaunchMode, type WidgetAction } from './native/month-widget'
import { notificationPermissionEvent, notificationPlan, syncZenpaNotifications } from './native/notifications'
import { skipStartupEnabled, usePrivacyMode } from './native/preferences'
import { checkForUpdate, dismissedUpdateVersion, shouldAutoCheckUpdate, type ReleaseUpdate } from './native/update'
import { QuickBillEdit } from './ui/QuickBillEdit'
import { Startup } from './ui/Startup'
import { UpdateDialog } from './ui/UpdateDialog'
import { EntryTemplateSheet } from './pages/EntryChoices'
import { BillEditor } from './pages/BillEditor'
import type { BillEditorPreset } from './pages/BillEditor'
import { Ledger } from './pages/Ledger'
import type { ProfileSection } from './pages/Profile'
import { BillToastTarget, Confirm, errorText, useAction, useEventCallback } from './ui/controls'
import { RepositoryContext } from './ui/RepositoryProvider'

const GlobalSearch = lazy(() => import('./ui/GlobalSearch').then(module => ({ default: module.GlobalSearch })))
const Calendar = lazy(() => import('./pages/Calendar').then(module => ({ default: module.Calendar })))
const Budgets = lazy(() => import('./pages/Budgets').then(module => ({ default: module.Budgets })))
const Gear = memo(lazy(() => import('./pages/Gear').then(module => ({ default: module.Gear }))))
const Statements = lazy(() => import('./pages/Statements').then(module => ({ default: module.Statements })))
const Statistics = lazy(() => import('./pages/Statistics'))
const Profile = memo(lazy(() => import('./pages/Profile').then(module => ({ default: module.Profile }))))
const Subscriptions = memo(lazy(() => import('./pages/Subscriptions').then(module => ({ default: module.Subscriptions }))))

const destinations = [
  { id: 'ledger', label: '明细', icon: ledgerSticker },
  { id: 'subscriptions', label: '契约', icon: subscriptionSticker },
  { id: 'gear', label: '装备', icon: gearSticker },
  { id: 'profile', label: '我的', icon: profileSticker },
] as const
type Shortcut = 'budgets' | 'calendar' | 'statements' | 'statistics'
type MainTab = typeof destinations[number]['id']
type Page = MainTab | Shortcut | 'allContracts'
type Launch = { icon: Shortcut; label: string; color: string; x: number; y: number }
type EditorSelection = { bill?: Bill; date?: string; preset?: BillEditorPreset }
const exitBackWindow = 2000
const mainTabIds = new Set<string>(destinations.map(tab => tab.id))
const isMainTab = (page: Page): page is MainTab => mainTabIds.has(page)

const nativeLaunch = Capacitor.getPlatform() === 'android'
  ? Promise.race([
    monthWidget.launch().then(result => result.mode).catch(() => 'resume' as const),
    new Promise<LaunchMode>(resolve => window.setTimeout(() => resolve('resume'), 1500)),
  ])
  : null

export default function App() {
  const { reduced } = useAnimationPreference()
  const [mode, setMode] = useState<LaunchMode | undefined>(() => {
    if (nativeLaunch) return undefined
    const navigation = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming
    return navigation?.type === 'navigate' ? 'cold' : 'resume'
  })
  const [finished, setFinished] = useState(reduced || document.hidden || skipStartupEnabled())
  const finish = useCallback(() => {
    setFinished(true)
    setMode(current => current === 'record' ? 'resume' : current)
  }, [])
  useEffect(() => {
    void nativeLaunch?.then(setMode)
  }, [])
  useEffect(() => {
    if (finished || mode !== 'cold') return
    if (reduced) finish()
    document.addEventListener('visibilitychange', finish)
    return () => document.removeEventListener('visibilitychange', finish)
  }, [mode, finished, reduced, finish])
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
  const startupPlaying = mode === 'cold' && !finished && !reduced
  const [introComplete, setIntroComplete] = useState(false)
  const completeIntro = useCallback(() => setIntroComplete(true), [])
  const [ledgerPainted, setLedgerPainted] = useState(false)
  const onLedgerMount = useCallback((node: HTMLDivElement | null) => {
    if (!node) return
    // 等首页提交后留出一帧绘制，再允许开屏退场。
    let frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(() => setLedgerPainted(true))
    })
    return () => cancelAnimationFrame(frame)
  }, [])
  if (error) return <main className="app-shell"><div className="card load-state" role="alert"><p>{error}</p>
    <button type="button" className="secondary-button" onClick={() => location.reload()}>重新加载</button>
  </div></main>
  const shouldMountBook = !!workspace && !!mode && (!startupPlaying || introComplete)
  return <>
    {shouldMountBook && <BookApp key={workspace.activeBookId} workspace={workspace} mode={mode} startupActive={startupPlaying} ledgerRef={startupPlaying ? onLedgerMount : undefined} finish={finish} />}
    {!mode && <div className="startup" aria-hidden="true" />}
    {startupPlaying && <Startup completeIntro={completeIntro} ready={ledgerPainted} finish={finish} />}
  </>
}

function BookApp({ workspace, mode, startupActive, ledgerRef, finish }: { workspace: Workspace; mode?: LaunchMode; startupActive: boolean; ledgerRef?: React.Ref<HTMLDivElement>; finish: () => void }) {
  const book = workspace.books.find(row => row.id === workspace.activeBookId)!
  const repository = useMemo(() => repositoryForBook(book.id), [book.id])
  const [searchOpen, setSearchOpen] = useState(false)
  const [clock, setClock] = useState(() => Math.floor(Date.now() / 60_000))
  const now = useMemo(() => new Date(clock * 60_000), [clock])
  const today = localDate(now)
  const [data, setData] = useState<Snapshot>()
  const [readError, setReadError] = useState('')
  const [page, setPage] = useState<Page>('ledger')
  const [mountedTabs, setMountedTabs] = useState<ReadonlySet<MainTab>>(() => new Set<MainTab>(['ledger']))
  const [tabAnimated, setTabAnimated] = useState(false)
  const [profile, setProfile] = useState<ProfileSection>()
  const [pageDirection, setPageDirection] = useState<1 | -1>(1)
  const [sweep, setSweep] = useState<{ id: number; tabs: boolean; launch?: Launch }>()
  const [month, setMonth] = useState(() => localDate().slice(0, 7))
  const [profileBudgetMonth, setProfileBudgetMonth] = useState<string>()
  const [skipping, setSkipping] = useState<DueReminder>()
  const [editor, setEditor] = useState<(EditorSelection & { session: number }) | null>(null)
  const [quickEdit, setQuickEdit] = useState<Bill>()
  const [templateOpen, setTemplateOpen] = useState(false)
  const [chart, setChart] = useState<{ month: string; type: Bill['type'] }>()
  const [highlight, setHighlight] = useState<{ id: string; sequence: number; settlement: 'burst' | 'quick'; totals: Bill['type'][] }>()
  const highlightSequence = useRef(0)
  const quickAction = useAction()
  const entryPress = useRef<{ timer: number; x: number; y: number }>(undefined)
  const releaseGuard = useRef<() => void>(undefined)
  const editorSequence = useRef(0)
  const { reduced } = useAnimationPreference()
  const [calendarDate, setCalendarDate] = useState('')
  const [notificationContract, setNotificationContract] = useState<string>()
  const [reminderJump, setReminderJump] = useState(0)
  const [toastTarget, setToastTarget] = useState<HTMLDivElement | null>(null)
  const [toast, setToast] = useState<{ text: string; undoId?: string; failed?: boolean; posted?: boolean; exitHint?: boolean }>()
  const exitBackUntil = useRef(0)
  const [undo, setUndo] = useState<BillUndoInfo>()
  const undoTask = useAction()
  const movedBill = useRef<{ undoId: string; id: string; date: string } | undefined>(undefined)
  const ledgerScroll = useRef(0)
  const [ledgerSession, setLedgerSession] = useState(0)
  const [availableUpdate, setAvailableUpdate] = useState<ReleaseUpdate>()
  const [updateDialogOpen, setUpdateDialogOpen] = useState(false)
  const autoCheckedUpdate = useRef(false)
  const ready = !!data

  useLayoutEffect(() => {
    if (ready) window.scrollTo(0, page === 'ledger' ? ledgerScroll.current : 0)
  }, [page, profile, ready])

  useEffect(() => {
    if (reduced) setSweep(undefined)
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
  useLayoutEffect(() => {
    if (!highlight) return
    const interrupt = () => setHighlight(undefined)
    const timer = window.setTimeout(interrupt, reduced ? 900 : 500)
    window.addEventListener('pointerdown', interrupt, true)
    window.addEventListener('keydown', interrupt, true)
    window.addEventListener('wheel', interrupt, true)
    return () => {
      window.clearTimeout(timer)
      window.removeEventListener('pointerdown', interrupt, true)
      window.removeEventListener('keydown', interrupt, true)
      window.removeEventListener('wheel', interrupt, true)
    }
  }, [highlight, reduced])
  useEffect(() => () => { cancelEntryPress(); releaseGuard.current?.() }, [])

  const privacy = usePrivacyMode()
  useEffect(() => {
    if (data && !startupActive) syncMonthWidget(data, privacy)
  }, [data, today, startupActive, privacy])

  useEffect(() => {
    if (!data || startupActive || !Capacitor.isNativePlatform()) return
    const timer = window.setTimeout(() => { void writeAutoBackup() }, 3000)
    return () => window.clearTimeout(timer)
  }, [data, workspace, startupActive])

  useEffect(() => {
    if (!ready || startupActive || autoCheckedUpdate.current || !shouldAutoCheckUpdate()) return
    let active = true
    const timer = window.setTimeout(() => {
      if (autoCheckedUpdate.current) return
      autoCheckedUpdate.current = true
      void checkForUpdate().then(result => {
        if (!active || result.status !== 'available') return
        setAvailableUpdate(result.update)
        if (dismissedUpdateVersion() !== result.update.version) {
          setUpdateDialogOpen(true)
        }
      })
    }, 2500)
    return () => { active = false; window.clearTimeout(timer) }
  }, [ready, startupActive])

  const subscriptions = data?.subscriptions
  const settings = data?.settings
  const bills = data?.bills
  const plan = useMemo(() => Capacitor.isNativePlatform() && settings && subscriptions && bills ? notificationPlan({ settings, subscriptions, bills }, book.id, today) : undefined,
    [settings, subscriptions, bills, book.id, today])
  useEffect(() => {
    if (!plan || startupActive || !Capacitor.isNativePlatform()) return
    const sync = () => syncZenpaNotifications(plan)
    sync()
    document.addEventListener('visibilitychange', sync)
    window.addEventListener(notificationPermissionEvent, sync)
    return () => {
      document.removeEventListener('visibilitychange', sync)
      window.removeEventListener(notificationPermissionEvent, sync)
    }
  }, [plan, startupActive])

  const reminderSettings = data?.settings.reminder
  const reminder = useMemo(() => reminderSettings && bills && dailyReminder(reminderSettings, bills, now), [reminderSettings, bills, now])
  const monthlyReminders = useMemo(() => reminderSettings ? dueMonthlyReminders(reminderSettings, now) : [], [reminderSettings, now])
  const notify = useCallback((text: string, undoId?: string, failed = false) => setToast({ text, undoId, failed }), [])
  const undoLast = (undoId: string) => void undoTask.run(async () => {
    try {
      const kind = await repository.undoBillChange(undoId)
      triggerFeedback('undo')
      const moved = movedBill.current
      if (moved?.undoId === undoId && (page === 'ledger' || page === 'calendar')) {
        selectMonth(moved.date.slice(0, 7))
        if (page === 'calendar') setCalendarDate(moved.date)
        setHighlight({ id: moved.id, sequence: ++highlightSequence.current, settlement: 'quick', totals: [] })
      } else setHighlight(undefined)
      movedBill.current = undefined
      setUndo(current => current?.id === undoId ? undefined : current)
      notify(kind === 'delete' ? '已恢复删除的账单' : kind === 'category' ? '已还原账单分类' : kind === 'note' ? '已还原账单备注' : '已撤销保存')
    } catch (cause) {
      notify(errorText(cause), undefined, true)
      throw cause
    }
  })
  const renewals = data?.renewals
  const notices = useMemo(() => subscriptions && renewals ? subscriptions.filter(row => attentionNeeded(row, renewals, today)).length : 0,
    [subscriptions, renewals, today])
  const templates = useMemo(() => templateOpen && data ? entryTemplates(data) : [], [templateOpen, data])

  const navigate = useEventCallback((target: Page, section?: ProfileSection, reminders = false, launch?: Launch) => {
    clearExitHint()
    if (page === 'ledger' && target !== 'ledger') ledgerScroll.current = window.scrollY
    if (target === 'ledger' && (page === 'calendar' || page === 'budgets') && month > today.slice(0, 7)) {
      selectMonth(today.slice(0, 7))
    }
    startTransition(() => {
      if (target !== 'statistics') setChart(undefined)
      if (page !== target || profile !== section) {
        const fromTab = Math.max(0, destinations.findIndex(tab => tab.id === (page === 'allContracts' ? 'subscriptions' : page)))
        const toTab = destinations.findIndex(tab => tab.id === target)
        const toMain = toTab !== -1 && !section
        const betweenTabs = toMain && fromTab !== toTab
        const goingBack = toMain || (profile === 'import' && section === 'backup')
        const direction = betweenTabs ? (toTab > fromTab ? 1 : -1) : (goingBack ? -1 : 1)
        setHighlight(undefined)
        setPageDirection(direction)
        setTabAnimated(true)
        setSweep(current => reduced ? undefined : { id: (current?.id ?? 0) + 1, tabs: betweenTabs, launch })
      }
      if (isMainTab(target) && !section) {
        setMountedTabs(current => current.has(target) ? current : new Set(current).add(target))
      }
      if (target === 'calendar') setCalendarDate('')
      setPage(target)
      setProfile(section)
      setProfileBudgetMonth(target === 'budgets' && page === 'profile' ? today.slice(0, 7) : undefined)
      if (!reminders) setNotificationContract(undefined)
      setReminderJump(value => reminders ? value + 1 : 0)
    })
  })

  function clearExitHint() {
    if (!exitBackUntil.current) return
    exitBackUntil.current = 0
    setToast(current => current?.exitHint ? undefined : current)
  }

  const returnFromBudget = () => navigate(profileBudgetMonth ? 'profile' : 'ledger')

  const onNativeBack = useEffectEvent(() => {
    if (handleBack()) { clearExitHint(); return }
    if (page === 'profile' && profile) { navigate('profile', profile === 'import' ? 'backup' : undefined); return }
    if (page === 'budgets') { returnFromBudget(); return }
    if (page === 'allContracts') { navigate('subscriptions'); return }
    if (page !== 'ledger') { navigate('ledger'); return }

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

  const onNotification = useEffectEvent((route: unknown, subscriptionId?: string) => {
    if (route !== 'ledger' && route !== 'subscriptions') return
    setSearchOpen(false)
    setEditor(null)
    setQuickEdit(undefined)
    setTemplateOpen(false)
    setNotificationContract(subscriptionId)
    navigate(route, undefined, route === 'subscriptions')
  })
  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return
    const listener = LocalNotifications.addListener('localNotificationActionPerformed', event => onNotification(event.notification.extra?.route, event.notification.extra?.subscriptionId))
    return () => { void listener.then(handle => handle.remove()).catch(() => {}) }
  }, [])

  const openEditor = useEventCallback((selection: EditorSelection = {}) => {
    clearExitHint()
    setEditor({ ...selection, session: ++editorSequence.current })
  })

  const selectMonth = useCallback((value: string) => {
    if (value === month) return
    ledgerScroll.current = 0
    setHighlight(undefined)
    if (page === 'ledger') window.scrollTo(0, 0)
    setMonth(value)
  }, [month, page])

  useLayoutEffect(() => {
    if (mode === 'record') setEditor({ date: localDate(), session: ++editorSequence.current })
    if (mode === 'record' || readError) finish()
  }, [mode, readError, finish])

  const onWidgetOpen = useEffectEvent((action: WidgetAction) => {
    finish()
    const date = localDate()
    setClock(Math.floor(Date.now() / 60_000))
    setSearchOpen(false)
    setQuickEdit(undefined)
    setTemplateOpen(false)
    setHighlight(undefined)
    ledgerScroll.current = 0
    setLedgerSession(value => value + 1)
    selectMonth(date.slice(0, 7))
    navigate('ledger')
    window.scrollTo(0, 0)
    if (action === 'record') openEditor({ date })
    else setEditor(null)
  })
  useEffect(() => {
    if (!ready || Capacitor.getPlatform() !== 'android') return
    const listener = monthWidget.addListener('open', event => onWidgetOpen(event.action))
    return () => { void listener.then(handle => handle.remove()) }
  }, [ready])

  const browseMonth = useCallback((value: string) => {
    if (value === (profileBudgetMonth ?? month)) return
    triggerFeedback('card')
    if (profileBudgetMonth) setProfileBudgetMonth(value)
    else selectMonth(value)
  }, [month, profileBudgetMonth, selectMonth])

  function refreshBill(bill: Bill) {
    setData(current => current && { ...current, bills: [...current.bills.filter(row => row.id !== bill.id), bill] })
  }

  function finishBill(bill: Bill, change: BillUndoInfo, message: string, previous?: Bill, burst = false) {
    refreshBill(bill)
    if (page === 'calendar' || page === 'ledger') selectMonth(bill.date.slice(0, 7))
    if (page === 'calendar') setCalendarDate(bill.date)
    const sameMonth = previous?.date.slice(0, 7) === bill.date.slice(0, 7)
    movedBill.current = previous && !sameMonth ? { undoId: change.id, id: previous.id, date: previous.date } : undefined
    const totals = previous && previous.type !== bill.type ? [previous.type, bill.type]
      : sameMonth && previous.amountFen === bill.amountFen ? [] : [bill.type]
    setHighlight({ id: bill.id, sequence: ++highlightSequence.current, settlement: burst ? 'burst' : 'quick', totals })
    triggerFeedback(bill.type === 'income' ? 'income' : 'success')
    setUndo(change)
    setToast({ text: message, undoId: change.id, posted: true })
  }

  function saved(bill: Bill, change: BillUndoInfo, burst: boolean) {
    setEditor(null)
    finishBill(bill, change, '账单已保存', editor?.bill, burst)
  }

  function cancelEntryPress() {
    if (entryPress.current) window.clearTimeout(entryPress.current.timer)
    entryPress.current = undefined
  }

  function guardLongPressRelease() {
    // The release can click a template if the sheet opened under the finger.
    const clear = () => {
      window.removeEventListener('click', swallow, true)
      window.removeEventListener('pointerdown', clear, true)
      releaseGuard.current = undefined
    }
    const swallow = (event: MouseEvent) => {
      if (!event.detail) return
      event.preventDefault()
      event.stopImmediatePropagation()
      clear()
    }
    releaseGuard.current = clear
    window.addEventListener('click', swallow, true)
    window.addEventListener('pointerdown', clear, true)
  }

  async function recordTemplate(template: Template) {
    const input = entryFrom(template, today)
    if (!template.fixedAmount || !template.amountFen) {
      setTemplateOpen(false)
      openEditor({ preset: { ...input, templateId: template.id } })
      return
    }
    const result = await repository.saveBillWithUndo({ ...input, amountFen: template.amountFen }, undefined, template.id)
    setTemplateOpen(false)
    finishBill(result.bill, result.undo, '账单已保存')
  }

  function tab(index: number) {
    const { id, label, icon } = destinations[index]
    const active = page === id
    const hasNotices = id === 'subscriptions' && notices > 0
    return <button type="button" key={id} data-tab={id} aria-current={active ? 'page' : undefined}
      aria-label={hasNotices ? `${label}，${notices} 项提醒` : undefined}
      onClick={() => {
        if (active && id === 'ledger') {
          if (window.scrollY > 1) {
            ledgerScroll.current = 0
            window.scrollTo({ top: 0, behavior: reduced ? 'instant' : 'smooth' })
          } else browseMonth(today.slice(0, 7))
          return
        }
        if (!active) triggerFeedback('select')
        if (hasNotices) setNotificationContract(undefined)
        if (!active || hasNotices) navigate(id, undefined, hasNotices)
      }}>
      <span className="nav-icon">
        {active && <span className="nav-indicator" aria-hidden="true"><Spark /><Spark /></span>}
        {id === 'subscriptions' && <img className="nav-card-back" src={icon} alt="" draggable={false} />}
        <img src={icon} alt="" draggable={false} />
        {hasNotices && <span className="nav-notice" aria-hidden="true">{notices}</span>}
      </span><span className="nav-label">{label}</span>
    </button>
  }

  const isMainView = !profile && isMainTab(page)
  const subpageKey = isMainView ? '' : page + (page === 'profile' ? ':' + (profile ?? '') : '')
  const recorded = useCallback((bill: Bill, message = '扣款已记入账单', change?: BillUndoInfo) => {
    refreshBill(bill)
    triggerFeedback('success')
    if (change) setUndo(change)
    setToast({ text: message, undoId: change?.id, posted: true })
  }, [])
  const navigateProfile = useCallback((value?: ProfileSection | 'budgets') => {
    if (value === 'budgets') navigate('budgets')
    else navigate('profile', value)
  }, [navigate])
  const repeat = useEventCallback((bill: Bill) => void quickAction.run(async () => {
    try {
      const result = await repository.saveBillWithUndo({ ...entryFrom(bill, today), amountFen: bill.amountFen })
      finishBill(result.bill, result.undo, '已再记一笔')
    } catch (error) { notify(errorText(error), undefined, true) }
  }))
  const remove = useEventCallback((bill: Bill) => void quickAction.run(async () => {
    try {
      const change = await repository.deleteBills([bill.id])
      triggerFeedback('danger')
      notify('已删除账单', change?.id)
    } catch (error) { notify(errorText(error), undefined, true) }
  }))
  const ledgerActions = useMemo(() => ({
    add: (date: string) => openEditor({ date }),
    editAmount: setQuickEdit,
    busy: quickAction.busy, highlight: highlight?.id, repeat, remove,
  }), [openEditor, quickAction.busy, highlight?.id, repeat, remove])

  const editBill = useCallback((bill: Bill) => openEditor({ bill }), [openEditor])
  const openUpdate = useCallback((update: ReleaseUpdate) => {
    setAvailableUpdate(update)
    setUpdateDialogOpen(true)
  }, [])
  const openLedger = useCallback(() => navigate('ledger'), [navigate])
  const recordReminder = useCallback(({ id, dueDate, type, categoryId, accountId, amountFen, note, title }: DueReminder) => openEditor({
    preset: { scheduleId: id, date: dueDate, type, categoryId, accountId, amountFen, note: note || title },
  }), [openEditor])
  const showReminders = page === 'ledger' && !startupActive
  const ledger = useMemo(() => data && (
    <Ledger key={ledgerSession} data={data} month={month} today={today} onMonth={browseMonth}
      search={() => { clearExitHint(); setSearchOpen(true) }} newBill={date => openEditor({ date })} editBill={editBill}
      chart={type => { setChart({ type, month }); navigate('statistics') }} highlight={highlight}
      actions={ledgerActions}
      reminders={monthlyReminders} recordReminder={recordReminder} skipReminder={setSkipping}
      dailyPrompt={reminder} reminderBook={showReminders ? book.id : undefined}
      shortcut={(target, label, button) => {
        const { left, top, width, height } = button.getBoundingClientRect()
        const color = getComputedStyle(button).getPropertyValue('--key-light')
        navigate(target, undefined, false, { icon: target, label, color, x: left + width / 2, y: top + height / 2 })
      }} />
  ), [data, ledgerSession, month, today, browseMonth, openEditor, editBill, navigate, highlight, ledgerActions, monthlyReminders, recordReminder, reminder, showReminders, book.id])

  return (
    <RepositoryContext.Provider value={repository}>
      <BillToastTarget.Provider value={setToastTarget}>
      <div className="app-shell" data-page={page} data-secondary={!isMainView || undefined} data-profile-section={profile} data-booting={startupActive || undefined}>
        <div className="tab-backdrop" aria-hidden="true" />
        <main className="main-content" aria-busy={!data && !readError}>
          {readError ? <div className="card load-state" role="alert"><p>{readError}</p>
            <button type="button" className="secondary-button" onClick={() => location.reload()}>重新加载</button>
          </div> : !data ? null : (
            <Suspense fallback={null}>
              {(mountedTabs.has('ledger') || page === 'ledger') && <div ref={ledgerRef} className="page-content page-tab"
                hidden={!(isMainView && page === 'ledger')}
                data-tab-enter={tabAnimated && !reduced ? (pageDirection > 0 ? 'forward' : 'back') : undefined}>
                {ledger}
              </div>}
              {(mountedTabs.has('subscriptions') || page === 'subscriptions') && <div className="page-content page-tab"
                hidden={!(isMainView && page === 'subscriptions')}
                data-tab-enter={tabAnimated && !reduced ? (pageDirection > 0 ? 'forward' : 'back') : undefined}>
                <Subscriptions data={data} today={today} navigate={navigate} jump={reminderJump} notificationId={notificationContract} notify={notify}
                  recorded={recorded} editBill={editBill} />
              </div>}
              {(mountedTabs.has('gear') || page === 'gear') && <div className="page-content page-tab"
                hidden={!(isMainView && page === 'gear')}
                data-tab-enter={tabAnimated && !reduced ? (pageDirection > 0 ? 'forward' : 'back') : undefined}>
                <Gear visible={isMainView && page === 'gear'} data={data} today={today} notify={notify} editBill={editBill} />
              </div>}
              {(mountedTabs.has('profile') || (page === 'profile' && !profile)) && <div className="page-content page-tab"
                hidden={!(isMainView && page === 'profile')}
                data-tab-enter={tabAnimated && !reduced ? (pageDirection > 0 ? 'forward' : 'back') : undefined}>
                <Profile data={data} today={today} section={undefined} notify={notify} navigate={navigateProfile} openLedger={openLedger}
                  availableUpdate={availableUpdate} onOpenUpdate={openUpdate} />
              </div>}
              {!isMainView && <m.div className="page-content" key={subpageKey}
                custom={pageDirection} variants={reduced ? undefined : pageMotion}
                initial="enter" animate="open">
                {page === 'allContracts' && <Subscriptions all data={data} today={today} navigate={navigate}
                  notify={notify} recorded={recorded} editBill={editBill} />}
                {page === 'statements' && <Statements bills={data.bills} today={today} month={month} back={openLedger}
                  openMonth={value => { browseMonth(value); navigate('ledger') }} />}
                {page === 'calendar' && <Calendar due={monthlyReminders} notify={notify} data={data} month={month} today={today} selected={calendarDate} onSelect={setCalendarDate} recordReminder={recordReminder} skipReminder={setSkipping}
                  onMonth={browseMonth} back={openLedger} actions={ledgerActions} editBill={editBill} />}
                {page === 'budgets' && <Budgets data={data} today={today} month={profileBudgetMonth ?? month}
                  onMonth={browseMonth} back={returnFromBudget} notify={notify} editBill={editBill} />}
                {page === 'statistics' && <Statistics data={data} today={today} initial={chart ?? { month, type: 'expense' }}
                  back={openLedger} editBill={editBill} />}
                {page === 'profile' && profile && <Profile data={data} today={today} section={profile} notify={notify} navigate={navigateProfile} openLedger={openLedger}
                  availableUpdate={availableUpdate} onOpenUpdate={openUpdate} />}
              </m.div>}
            </Suspense>
          )}
        </main>
      </div>
      {!reduced && sweep && <div className="page-sweep" key={sweep.id} aria-hidden="true"
        data-back={pageDirection < 0 || undefined} data-tabs={sweep.tabs || undefined}>
        {sweep.launch ? <div className="channel-reveal" style={{
          '--signal': sweep.launch.color, '--from-x': sweep.launch.x + 'px', '--from-y': sweep.launch.y + 'px',
        } as CSSProperties} onAnimationEnd={event => {
          if (event.animationName === 'channel-title') setSweep(current => current === sweep ? undefined : current)
        }}>
          <div className="channel-title">
            <FeatureIcon name={sweep.launch.icon} glyph size={54} />
            <strong>{sweep.launch.label}</strong>
          </div>
        </div> : <div className="sweep-cut" onAnimationEnd={event => {
          if (event.animationName === 'channel-cut') setSweep(current => current === sweep ? undefined : current)
        }} />}
      </div>}
      {isMainView && <nav className="bottom-nav" aria-label="主导航">
        {tab(0)}{tab(1)}
        <m.button type="button" className="nav-entry" disabled={!data || !!readError}
          whileTap={reduced || !data || !!readError ? undefined : { scale: .84, y: 5, rotate: -5 }} transition={pressSpring}
          onPointerDown={event => {
            if (!event.isPrimary || event.button !== 0) return
            cancelEntryPress()
            entryPress.current = { x: event.clientX, y: event.clientY, timer: window.setTimeout(() => {
              guardLongPressRelease()
              triggerFeedback('select')
              if (data && data.templates.some(row => usableTemplate(data, row))) { quickAction.clearError(); setTemplateOpen(true) }
              else openEditor()
            }, 350) }
          }} onPointerMove={event => {
            const start = entryPress.current
            if (start && Math.hypot(event.clientX - start.x, event.clientY - start.y) > 10) cancelEntryPress()
          }} onPointerUp={cancelEntryPress} onPointerCancel={cancelEntryPress} onPointerLeave={cancelEntryPress}
          onContextMenu={event => event.preventDefault()}
          onClick={() => { triggerFeedback('select'); openEditor() }}>
          <svg className="entry-charge" viewBox="0 0 76 76" aria-hidden="true">
            <circle cx="38" cy="38" r="34" pathLength="1" />
          </svg>
          <RecordIcon />
          <span className="nav-entry-label">记账</span>
        </m.button>
        {tab(2)}{tab(3)}
      </nav>}
      <DialogPresence>{skipping && <Confirm title={'跳过「' + skipping.title + '」？'}
        description={'跳过 ' + skipping.dueDate + ' 这一次，下期照常提醒。'}
        actionLabel="跳过本次" close={() => setSkipping(undefined)} action={async () => {
          if (!await repository.markMonthlyReminderHandled(skipping.id, skipping.dueDate.slice(0, 7))) throw new Error('这期提醒已变更')
          notify('已跳过本次提醒')
        }} />}</DialogPresence>
      <DialogPresence settlement={highlight?.settlement}>{data && templateOpen && <EntryTemplateSheet templates={templates} data={data}
        busy={quickAction.busy} error={quickAction.error} close={() => setTemplateOpen(false)}
        select={row => void quickAction.run(() => recordTemplate(row))} />}</DialogPresence>
      <Suspense fallback={null}>
        <DialogPresence settlement={highlight?.settlement}>{data && quickEdit && <QuickBillEdit bill={quickEdit} data={data}
          close={() => setQuickEdit(undefined)} save={async changes => {
            const result = await repository.saveBillWithUndo({ ...quickEdit, ...changes }, quickEdit)
            setQuickEdit(undefined)
            finishBill(result.bill, result.undo, '账单已保存', quickEdit)
          }} />}</DialogPresence>
        <DialogPresence>{data && searchOpen && <GlobalSearch data={data} today={today} close={() => setSearchOpen(false)} notify={notify} openBill={bill => {
          openEditor({ bill })
        }} />}</DialogPresence>
      </Suspense>
      <DialogPresence>{updateDialogOpen && availableUpdate && <UpdateDialog key={availableUpdate.version}
        update={availableUpdate} close={() => setUpdateDialogOpen(false)} />}</DialogPresence>
      <DialogPresence settlement={highlight?.settlement}>{data && editor && <BillEditor key={editor.session} bookId={book.id} data={data} bill={editor.bill} date={editor.date ?? today}
        preset={editor.preset} close={() => setEditor(null)} saved={saved} notify={notify} />}</DialogPresence>
      </BillToastTarget.Provider>
      {createPortal(<AnimatePresence>{toast && <div className="toast-anchor" data-secondary={toastTarget || !isMainView ? true : undefined}
        data-posted={toast.posted || undefined} data-stamping={toast.posted && highlight ? '' : undefined} key={toast.undoId ?? "toast"}>
        <m.div className="toast" {...(!reduced && !toast.posted && feedbackMotion)}
          transition={{ duration: reduced ? 0 : motionTime.micro, ease: motionEase }}>
          {toast.posted ? <Spark /> : !toast.exitHint && <Icon name={toast.failed ? 'close' : 'check-circle'} size={18} active={!toast.failed} />}
          <span role={toast.failed ? 'alert' : 'status'}>{toast.text}</span>
          {toast.undoId && toast.undoId === undo?.id && <button className="toast-action" type="button" disabled={undoTask.busy} onClick={() => { if (toast.undoId) undoLast(toast.undoId) }}>撤销</button>}
        </m.div>
      </div>}</AnimatePresence>, toastTarget ?? document.body)}
    </RepositoryContext.Provider>
  )
}
