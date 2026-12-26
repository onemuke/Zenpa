import { App as CapApp } from '@capacitor/app'
import { Capacitor } from '@capacitor/core'
import { LocalNotifications } from '@capacitor/local-notifications'
import { FeatureIcon, Icon, warmEntryIcons } from './ui/icons'
import { Activity, type CSSProperties, lazy, memo, type ReactNode, startTransition, Suspense, useCallback, useEffect, useEffectEvent, useLayoutEffect, useMemo, useRef, useState } from 'react'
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
import { dailyReminder, dueMonthlyReminders, nextReminderCheck, type DueReminder } from './data/reminders'
import { reconcileMonth, updateMonth } from './data/bill-query'
import type { BillUndoInfo } from './data/bill-undo'
import type { Bill, BookData, Template } from './data/model'
import { repository, type LedgerData, type LinkedData } from './data/repository'
import { attentionNeeded } from './data/subscriptions'
import { handleBack } from './native/back-stack'
import { scheduleInitialSync, schedulePreloads } from './native/startup-work'
import { cancelOnHide, foregroundTimeout } from './native/foreground'
import { feedbackPreload, triggerFeedback } from './native/feedback'
import { monthWidget, syncMonthWidget, type LaunchMode, type WidgetAction } from './native/month-widget'
import { notificationPermissionEvent, notificationPlan, syncZenpaNotifications } from './native/notifications'
import { skipStartupEnabled, usePrivacyMode } from './native/preferences'
import { checkForUpdate, dismissedUpdateVersion, shouldAutoCheckUpdate, type ReleaseUpdate } from './native/update'
import { useTemplateUsage } from './ui/use-bills'
import { Startup } from './ui/Startup'
import { UpdateDialog } from './ui/UpdateDialog'
import type { BillEditorPreset } from './pages/BillEditor'
import { Ledger } from './pages/Ledger'
import type { ProfileSection } from './pages/Profile'
import { BillToastTarget, Confirm, errorText, useAction, useEventCallback } from './ui/controls'

const loadEditor = () => import('./pages/BillEditor')
const loadChoices = () => import('./pages/EntryChoices')
const BillEditor = lazy(() => loadEditor().then(module => ({ default: module.BillEditor })))
const EntryTemplateSheet = lazy(() => loadChoices().then(module => ({ default: module.EntryTemplateSheet })))
const QuickBillEdit = lazy(() => import('./ui/QuickBillEdit').then(module => ({ default: module.QuickBillEdit })))
const GlobalSearch = lazy(() => import('./ui/GlobalSearch').then(module => ({ default: module.GlobalSearch })))
const Calendar = lazy(() => import('./pages/Calendar').then(module => ({ default: module.Calendar })))
const Budgets = lazy(() => import('./pages/Budgets').then(module => ({ default: module.Budgets })))
const loadGear = () => import('./pages/Gear')
const loadProfile = () => import('./pages/Profile')
const loadSubscriptions = () => import('./pages/Subscriptions')
const Gear = memo(lazy(() => loadGear().then(module => ({ default: module.Gear }))))
const Statements = lazy(() => import('./pages/Statements').then(module => ({ default: module.Statements })))
const Statistics = lazy(() => import('./pages/Statistics'))
const Profile = memo(lazy(() => loadProfile().then(module => ({ default: module.Profile }))))
const Subscriptions = memo(lazy(() => loadSubscriptions().then(module => ({ default: module.Subscriptions }))))
const Tips = lazy(() => import('./pages/Tips').then(module => ({ default: module.Tips })))

const tabLoaders = { subscriptions: loadSubscriptions, gear: loadGear, profile: loadProfile }
const destinations = [
  { id: 'ledger', label: '明细', icon: ledgerSticker },
  { id: 'subscriptions', label: '契约', icon: subscriptionSticker },
  { id: 'gear', label: '装备', icon: gearSticker },
  { id: 'profile', label: '我的', icon: profileSticker },
] as const
type Shortcut = 'budgets' | 'calendar' | 'statements' | 'statistics'
type MainTab = typeof destinations[number]['id']
type Page = MainTab | Shortcut | 'allContracts' | 'tips'
type Launch = { icon: Shortcut; label: string; color: string; x: number; y: number }
type Navigation = { target: Page; section?: ProfileSection; reminders: boolean; launch?: Launch }
type EditorSelection = { bill?: Bill; date?: string; preset?: BillEditorPreset }
const exitBackWindow = 2000
const mainTabIds = new Set<string>(destinations.map(tab => tab.id))
const isMainTab = (page: Page): page is MainTab => mainTabIds.has(page)
const needsHistory = (page: Page) => page === 'subscriptions' || page === 'allContracts'
  || page === 'statements' || page === 'statistics' || page === 'profile'
const needsLinks = (page: Page, section?: ProfileSection) => page === 'subscriptions' || page === 'allContracts'
  || page === 'gear' || !!section

// 休眠期间解除事件、计时器和数据库订阅，保留各页筛选、滚动与选择状态。
const TabSlot = memo(function TabSlot({ active, children }: { active: boolean; children: ReactNode }) {
  return <Activity mode={active ? 'visible' : 'hidden'}>{children}</Activity>
}, (prev, next) => !prev.active && !next.active)

const nativeLaunch = Capacitor.getPlatform() === 'android'
  ? Promise.race([
    monthWidget.launch().then(result => result.mode).catch(() => 'resume' as const),
    new Promise<LaunchMode>(resolve => window.setTimeout(() => resolve('resume'), 1500)),
  ])
  : null

// Android 原生分流与打开数据库并行。读取失败统一由下方实时查询显示。
if (nativeLaunch) void repository.prepare().catch(() => {})

const pendingLinks: LinkedData = { subscriptions: [], renewals: [], gear: [] }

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
    void nativeLaunch?.then(value => {
      if (value === 'record') void loadEditor().catch(() => {})
      setMode(value)
    })
  }, [])
  useEffect(() => {
    if (finished || mode !== 'cold') return
    if (reduced) finish()
    document.addEventListener('visibilitychange', finish)
    return () => document.removeEventListener('visibilitychange', finish)
  }, [mode, finished, reduced, finish])
  const startupPlaying = mode === 'cold' && !finished && !reduced
  // 利用开屏的两个自然节点分批挂载首页，慢设备仍等流水绘制后才揭幕。
  const [summaryReady, setSummaryReady] = useState(false)
  const [introDone, setIntroDone] = useState(false)
  const prepareSummary = useCallback(() => startTransition(() => setSummaryReady(true)), [])
  const completeIntro = useCallback(() => startTransition(() => setIntroDone(true)), [])
  const [ledgerPainted, setLedgerPainted] = useState(false)
  const onLedgerMount = useCallback((node: HTMLDivElement | null) => {
    if (!node) return
    // 等首页提交后留出一帧绘制，再允许开屏退场。
    let frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(() => setLedgerPainted(true))
    })
    return () => cancelAnimationFrame(frame)
  }, [])
  return <>
    {mode && <BookApp deferHome={startupPlaying && !summaryReady && !introDone} deferBills={startupPlaying && !introDone}
      mode={mode} startupActive={startupPlaying} ledgerRef={startupPlaying && introDone && !ledgerPainted ? onLedgerMount : undefined} finish={finish} />}
    {!mode && <div className="startup" aria-hidden="true" />}
    {startupPlaying && <Startup prepareSummary={prepareSummary} completeIntro={completeIntro} ready={ledgerPainted} finish={finish} />}
  </>
}

function BookApp({ mode, deferHome, deferBills, startupActive, ledgerRef, finish }: {
  deferHome: boolean; deferBills: boolean; mode: LaunchMode; startupActive: boolean
  ledgerRef?: React.Ref<HTMLDivElement>; finish: () => void
}) {
  const [searchOpen, setSearchOpen] = useState(false)
  const [clock, setClock] = useState(() => Math.floor(Date.now() / 60_000))
  const now = useMemo(() => new Date(clock * 60_000), [clock])
  const today = localDate(now)
  const [base, setBase] = useState<LedgerData & { fullHistory: boolean }>()
  const [links, setLinks] = useState<LinkedData & { fullLinks: boolean }>()
  const data = useMemo<BookData | undefined>(() => base && { ...base, ...(links ?? pendingLinks) }, [base, links])
  const [readError, setReadError] = useState('')
  const [page, setPage] = useState<Page>('ledger')
  const [pendingPage, setPendingPage] = useState<Navigation>()
  const [mountedTabs, setMountedTabs] = useState<ReadonlySet<MainTab>>(() => new Set<MainTab>(['ledger']))
  const [tabAnimated, setTabAnimated] = useState(false)
  const [profile, setProfile] = useState<ProfileSection>()
  const [pageDirection, setPageDirection] = useState<1 | -1>(1)
  const [sweep, setSweep] = useState<{ id: number; tabs: boolean; launch?: Launch }>()
  const [month, setMonth] = useState(() => localDate().slice(0, 7))
  const [monthBillsState, setMonthBillsState] = useState<{ month: string; bills: Bill[] }>()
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
  const ready = !deferHome && !!data && monthBillsState !== undefined
  useEffect(() => {
    if (!ready || startupActive) return
    return schedulePreloads(loadEditor, feedbackPreload())
  }, [ready, startupActive])

  const activeMonth = monthBillsState?.month ?? month
  const monthBills = monthBillsState?.bills ?? []

  useLayoutEffect(() => {
    if (ready) window.scrollTo(0, page === 'ledger' ? ledgerScroll.current : 0)
  }, [page, profile, ready])

  useEffect(() => {
    if (reduced) setSweep(undefined)
  }, [reduced])

  // 首次用到历史或关联详情才扩大查询范围。保留已加载的范围，避免来回切页时重复读取。
  const otherMonth = month !== today.slice(0, 7)
  const fullHistory = !!base?.fullHistory || otherMonth || searchOpen || (!!pendingPage && needsHistory(pendingPage.target))
  const homeDate = fullHistory ? undefined : today
  useEffect(() => {
    // 扩大查询范围后可能首次挂载懒加载页面，让数据与页面在同一过渡中提交。
    const live = repository.observeLedger(rows => startTransition(() => setBase({ ...rows, fullHistory: !homeDate })),
      cause => setReadError(errorText(cause)), homeDate)
    return () => live.unsubscribe()
  }, [homeDate])
  // 首页先提交收支与流水。正常开屏期间提前补齐关联数据，其他入口不等待开屏。
  const loadLinks = !!base && (startupActive || !!monthBillsState || !!editor || !!pendingPage || page !== 'ledger')
  const fullLinks = !!links?.fullLinks || !!editor || (!!pendingPage && needsLinks(pendingPage.target, pendingPage.section))
  useEffect(() => {
    if (!loadLinks) return
    const live = repository.observeLinks(rows => startTransition(() => setLinks({ ...rows, fullLinks })),
      cause => setReadError(errorText(cause)), fullLinks)
    return () => live.unsubscribe()
  }, [loadLinks, fullLinks])
  const undoId = toast?.undoId
  useEffect(() => {
    if (!undoId) return
    const history = repository.observeUndo(setUndo, () => setUndo(undefined))
    return () => history.unsubscribe()
  }, [undoId])
  const waitForHistory = otherMonth && !base?.fullHistory
  useEffect(() => {
    if (waitForHistory) return
    let active = true
    const live = repository.observeBillsInRange(
      month + '-01',
      month + '-31',
      rows => {
        if (!active) return
        setMonthBillsState(current => {
          const bills = reconcileMonth(current?.month === month ? current.bills : [], rows)
          return current?.bills === bills ? current : { month, bills }
        })
      },
      cause => { if (active) setReadError(errorText(cause)) },
    )
    return () => { active = false; live.unsubscribe() }
  }, [month, waitForHistory])
  const usage = useTemplateUsage(templateOpen && (data?.templates.length ?? 0) > 1)
  const reminderSettings = data?.settings.reminder
  useEffect(() => {
    let timer: number | undefined
    const syncTimer = () => {
      window.clearTimeout(timer)
      if (document.hidden) return
      const current = new Date()
      setClock(Math.floor(current.getTime() / 60_000))
      timer = window.setTimeout(syncTimer, nextReminderCheck(current, reminderSettings) - current.getTime())
    }
    syncTimer()
    document.addEventListener('visibilitychange', syncTimer)
    window.addEventListener('focus', syncTimer)
    return () => {
      document.removeEventListener('visibilitychange', syncTimer)
      window.removeEventListener('focus', syncTimer)
      window.clearTimeout(timer)
    }
  }, [reminderSettings])
  useEffect(() => {
    if (!toast) return
    return foregroundTimeout(() => setToast(undefined), toast.exitHint ? exitBackWindow : toast.undoId ? 6500 : 3200)
  }, [toast])
  useLayoutEffect(() => {
    if (!highlight) return
    const interrupt = () => setHighlight(undefined)
    const cancel = foregroundTimeout(interrupt, 950)
    window.addEventListener('pointerdown', interrupt, true)
    window.addEventListener('keydown', interrupt, true)
    window.addEventListener('wheel', interrupt, true)
    return () => {
      cancel()
      window.removeEventListener('pointerdown', interrupt, true)
      window.removeEventListener('keydown', interrupt, true)
      window.removeEventListener('wheel', interrupt, true)
    }
  }, [highlight])
  useEffect(() => cancelOnHide(() => { cancelEntryPress(); releaseGuard.current?.() }), [])

  const privacy = usePrivacyMode()
  const dayStats = data?.dayStats
  const widgetStarted = useRef(false)
  useEffect(() => {
    if (!dayStats || startupActive || Capacitor.getPlatform() !== 'android') return
    const sync = () => {
      widgetStarted.current = true
      syncMonthWidget(dayStats, privacy)
    }
    // 开启隐私模式时立即遮住桌面金额。
    if (widgetStarted.current || privacy) sync()
    else return scheduleInitialSync(200, sync)
  }, [dayStats, today, startupActive, privacy])

  useEffect(() => {
    if (!ready || startupActive || autoCheckedUpdate.current || !shouldAutoCheckUpdate()) return
    let active = true
    const cancel = foregroundTimeout(() => {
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
    return () => { active = false; cancel() }
  }, [ready, startupActive])

  const subscriptions = links?.subscriptions
  const settings = data?.settings
  const notificationDay = useRef<string | undefined>(undefined)
  useEffect(() => {
    if (startupActive || !Capacitor.isNativePlatform() || !settings || !subscriptions || !dayStats) return
    let plan: ReturnType<typeof notificationPlan> | undefined
    let offset: number
    const sync = (refresh = false) => {
      const newDay = notificationDay.current !== today
      notificationDay.current = today
      const zone = new Date().getTimezoneOffset()
      if (!plan || offset !== zone) {
        plan = notificationPlan({ settings, subscriptions, dayStats }, today)
        offset = zone
      }
      syncZenpaNotifications(plan, refresh || newDay)
    }
    const cancel = notificationDay.current ? sync() : scheduleInitialSync(350, sync)
    const refresh = () => {
      // 跨日时交给时钟更新后的新计划，避免先拿昨天的计划同步一次。
      if (document.hidden || localDate() !== today) return
      cancel?.()
      sync(true)
    }
    document.addEventListener('visibilitychange', refresh)
    window.addEventListener(notificationPermissionEvent, refresh)
    return () => {
      cancel?.()
      document.removeEventListener('visibilitychange', refresh)
      window.removeEventListener(notificationPermissionEvent, refresh)
    }
  }, [settings, subscriptions, dayStats, today, startupActive])

  const reminder = useMemo(() => reminderSettings && dayStats && dailyReminder(reminderSettings, dayStats, now), [reminderSettings, dayStats, now])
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
  const renewals = links?.renewals
  const notices = useMemo(() => subscriptions && renewals ? subscriptions.filter(row => attentionNeeded(row, renewals, today)).length : 0,
    [subscriptions, renewals, today])
  const templates = useMemo(() => templateOpen && data ? entryTemplates(data, usage) : [], [templateOpen, data, usage])

  const pageReady = useCallback((target: Page, section?: ProfileSection) =>
    (!needsHistory(target) || base?.fullHistory) && (!needsLinks(target, section) || links?.fullLinks),
  [base?.fullHistory, links?.fullLinks])
  const navigate = useEventCallback((target: Page, section?: ProfileSection, reminders: boolean = false, launch?: Launch) => {
    clearExitHint()
    // 首次切页时保留原画面，数据就绪后再同时切换内容、导航和扫屏动画。
    if (!pageReady(target, section)) {
      setPendingPage({ target, section, reminders, launch })
      return
    }
    setPendingPage(undefined)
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

  useEffect(() => {
    if (!pendingPage) return
    const { target, section, reminders, launch } = pendingPage
    if (pageReady(target, section)) navigate(target, section, reminders, launch)
  }, [pendingPage, pageReady, navigate])

  function clearExitHint() {
    if (!exitBackUntil.current) return
    exitBackUntil.current = 0
    setToast(current => current?.exitHint ? undefined : current)
  }

  const returnFromBudget = () => navigate(profileBudgetMonth ? 'profile' : 'ledger')

  const onNativeBack = useEffectEvent(() => {
    if (pendingPage) { setPendingPage(undefined); return }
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
    setPendingPage(undefined)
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

  const refreshBill = useCallback((bill: Bill) => {
    setMonthBillsState(current => {
      if (!current) return current
      const bills = updateMonth(current.bills, current.month, bill)
      return current.bills === bills ? current : { month: current.month, bills }
    })
  }, [])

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
      onPointerDown={event => {
        if (event.isPrimary && event.button === 0 && id !== 'ledger' && !mountedTabs.has(id)) {
          void tabLoaders[id]().catch(() => {})
        }
      }}
      onClick={() => {
        if (active && pendingPage) { setPendingPage(undefined); return }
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
  }, [refreshBill])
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
    busy: quickAction.busy, repeat, remove,
  }), [openEditor, quickAction.busy, repeat, remove])

  const editBill = useCallback((bill: Bill) => openEditor({ bill }), [openEditor])
  const openUpdate = useCallback((update: ReleaseUpdate) => {
    setAvailableUpdate(update)
    setUpdateDialogOpen(true)
  }, [])
  const openLedger = useCallback(() => navigate('ledger'), [navigate])
  const openLedgerMonth = useCallback((value: string) => {
    ledgerScroll.current = 0
    selectMonth(value)
    navigate('ledger')
  }, [navigate, selectMonth])
  const openTips = useCallback(() => navigate('tips'), [navigate])
  const recordReminder = useCallback(({ id, dueDate, type, categoryId, amountFen, note, title }: DueReminder) => openEditor({
    preset: { scheduleId: id, date: dueDate, type, categoryId, amountFen, note: note || title },
  }), [openEditor])
  const showReminders = page === 'ledger'
  const ledgerActive = isMainView && page === 'ledger'
  const ledger = useMemo(() => data && monthBillsState && (
    <Ledger coldStart={startupActive} deferBills={deferBills} key={ledgerSession} data={data} bills={monthBills} month={activeMonth} today={today} onMonth={browseMonth}
      search={() => { clearExitHint(); setSearchOpen(true) }} newBill={date => openEditor({ date })} editBill={editBill}
      openTips={openTips}
      chart={type => { setChart({ type, month: activeMonth }); navigate('statistics') }} highlight={highlight}
      actions={ledgerActions}
      reminders={monthlyReminders} recordReminder={recordReminder} skipReminder={setSkipping}
      dailyPrompt={reminder} showReminders={showReminders}
      shortcut={(target, label, button) => {
        const { left, top, width, height } = button.getBoundingClientRect()
        const color = getComputedStyle(button).getPropertyValue('--key-light')
        navigate(target, undefined, false, { icon: target, label, color, x: left + width / 2, y: top + height / 2 })
      }} />
  ), [data, monthBillsState, ledgerSession, monthBills, activeMonth, today, browseMonth, openEditor, editBill, openTips, navigate, highlight, ledgerActions, monthlyReminders, recordReminder, reminder, showReminders, startupActive, deferBills])
  const currentMonthBills = activeMonth === today.slice(0, 7) ? monthBills : undefined

  return (
    <>
      <BillToastTarget.Provider value={setToastTarget}>
      <div className="app-shell" data-page={page} data-secondary={!isMainView || undefined} data-profile-section={profile} data-booting={startupActive || undefined}>
        <div className="tab-backdrop" aria-hidden="true" />
        <main className="main-content" aria-busy={!ready && !readError}>
          {readError ? <div className="card load-state" role="alert"><p>{readError}</p>
            <button type="button" className="secondary-button" onClick={() => location.reload()}>重新加载</button>
          </div> : !ready ? null : (
            <Suspense fallback={null}>
              {(mountedTabs.has('ledger') || page === 'ledger') && <div ref={ledgerRef} className="page-content page-tab"
                hidden={!ledgerActive}
                data-tab-enter={tabAnimated && !reduced ? (pageDirection > 0 ? 'forward' : 'back') : undefined}>
                <TabSlot active={ledgerActive}>{ledger}</TabSlot>
              </div>}
              {(mountedTabs.has('subscriptions') || page === 'subscriptions') && <div className="page-content page-tab"
                hidden={!(isMainView && page === 'subscriptions')}
                data-tab-enter={tabAnimated && !reduced ? (pageDirection > 0 ? 'forward' : 'back') : undefined}>
                <TabSlot active={isMainView && page === 'subscriptions'}>
                  <Subscriptions data={data} today={today} navigate={navigate} jump={reminderJump} notificationId={notificationContract} notify={notify}
                    recorded={recorded} editBill={editBill} />
                </TabSlot>
              </div>}
              {(mountedTabs.has('gear') || page === 'gear') && <div className="page-content page-tab"
                hidden={!(isMainView && page === 'gear')}
                data-tab-enter={tabAnimated && !reduced ? (pageDirection > 0 ? 'forward' : 'back') : undefined}>
                <TabSlot active={isMainView && page === 'gear'}>
                  <Gear visible={isMainView && page === 'gear'} data={data} today={today} notify={notify} editBill={editBill} />
                </TabSlot>
              </div>}
              {(mountedTabs.has('profile') || (page === 'profile' && !profile)) && <div className="page-content page-tab"
                hidden={!(isMainView && page === 'profile')}
                data-tab-enter={tabAnimated && !reduced ? (pageDirection > 0 ? 'forward' : 'back') : undefined}>
                <TabSlot active={isMainView && page === 'profile'}>
                  <Profile data={data} currentMonthBills={currentMonthBills} today={today} section={undefined} notify={notify} navigate={navigateProfile} openMonth={openLedgerMonth}
                    availableUpdate={availableUpdate} onOpenUpdate={openUpdate} />
                </TabSlot>
              </div>}
              {!isMainView && <m.div className="page-content" key={subpageKey}
                custom={pageDirection} variants={reduced ? undefined : pageMotion}
                initial="enter" animate="open">
                {page === 'allContracts' && <Subscriptions all data={data} today={today} navigate={navigate}
                  notify={notify} recorded={recorded} editBill={editBill} />}
                {page === 'statements' && <Statements dayStats={data.dayStats} today={today} month={activeMonth} back={openLedger}
                  openMonth={value => { browseMonth(value); navigate('ledger') }} />}
                {page === 'calendar' && <Calendar due={monthlyReminders} notify={notify} data={data} bills={monthBills} month={activeMonth} today={today} selected={calendarDate} onSelect={setCalendarDate} recordReminder={recordReminder} skipReminder={setSkipping}
                  onMonth={browseMonth} back={openLedger} actions={ledgerActions} highlightId={highlight?.id} editBill={editBill} />}
                {page === 'budgets' && <Budgets data={data} bills={profileBudgetMonth ? undefined : monthBills} today={today} month={profileBudgetMonth ?? activeMonth}
                  onMonth={browseMonth} back={returnFromBudget} notify={notify} editBill={editBill} />}
                {page === 'statistics' && <Statistics data={data} today={today} initial={chart ?? { month: activeMonth, type: 'expense' }}
                  back={openLedger} editBill={editBill} />}
                {page === 'tips' && <Tips back={openLedger} backLabel="明细" onRecord={() => { openLedger(); openEditor({ date: today }) }} />}
                {page === 'profile' && profile && <Profile data={data} currentMonthBills={currentMonthBills} today={today} section={profile} notify={notify} navigate={navigateProfile} openMonth={openLedgerMonth}
                  onRecord={() => { openLedger(); openEditor({ date: today }) }}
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
            void loadEditor().catch(() => {})
            if (data && Capacitor.getPlatform() === 'android') void warmEntryIcons(data.categories)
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
      <Suspense fallback={null}>
        <DialogPresence settlement={highlight?.settlement}>{data && templateOpen && <EntryTemplateSheet templates={templates} data={data}
          busy={quickAction.busy} error={quickAction.error} close={() => setTemplateOpen(false)}
          select={row => void quickAction.run(() => recordTemplate(row))} />}</DialogPresence>
      </Suspense>
      <Suspense fallback={null}>
        <DialogPresence settlement={highlight?.settlement}>{data && quickEdit && <QuickBillEdit bill={quickEdit} data={data}
          close={() => setQuickEdit(undefined)} save={async changes => {
            const result = await repository.saveBillWithUndo({ ...quickEdit, ...changes }, quickEdit)
            setQuickEdit(undefined)
            finishBill(result.bill, result.undo, '账单已保存', quickEdit)
          }} />}</DialogPresence>
        <DialogPresence>{data && base?.fullHistory && searchOpen && <GlobalSearch data={data} today={today} close={() => setSearchOpen(false)} notify={notify} openBill={bill => {
          openEditor({ bill })
        }} />}</DialogPresence>
      </Suspense>
      <DialogPresence>{updateDialogOpen && availableUpdate && <UpdateDialog key={availableUpdate.version}
        update={availableUpdate} close={() => setUpdateDialogOpen(false)} />}</DialogPresence>
      <Suspense fallback={null}>
        <DialogPresence settlement={highlight?.settlement}>{data && editor && (!editor.bill || links?.fullLinks) && <BillEditor key={editor.session} data={data} currentMonth={activeMonth} currentMonthBills={monthBills} bill={editor.bill} date={editor.date ?? today}
          preset={editor.preset} close={() => setEditor(null)} saved={saved} notify={notify} />}</DialogPresence>
      </Suspense>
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
    </>
  )
}
